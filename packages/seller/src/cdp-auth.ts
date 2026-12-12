import { createPrivateKey, randomBytes, sign } from 'node:crypto';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import type { FacilitatorConfig } from '@x402/core/server';
import { z } from 'zod';

/** URL oficial do facilitador x402 v2 da Coinbase Developer Platform (CDP). */
export const CDP_FACILITATOR_URL = 'https://api.cdp.coinbase.com/platform/v2/x402';

const CORRELATION_CONTEXT = 'sdk_language=typescript,source=x402';

export interface CredenciaisCdp {
  apiKeyId: string;
  apiKeySecret: string;
}

export interface OpcoesJwtCdp extends CredenciaisCdp {
  metodo: 'GET' | 'POST';
  host: string;
  caminho: string;
  agoraSegundos?: number;
  expiraEmSegundos?: number;
  nonce?: string;
}

const CredenciaisCdpSchema = z.object({
  apiKeyId: z.string().min(1),
  apiKeySecret: z.string().min(1),
});

function codificarBase64UrlJson(valor: object): string {
  return Buffer.from(JSON.stringify(valor), 'utf8').toString('base64url');
}

/**
 * Gera um JWT de curta duração (padrão 120 s) no formato exigido pela API REST da CDP.
 * Suporta chaves Ed25519 (base64 de 64 bytes — padrão do portal CDP) e EC P-256 (PEM).
 */
export function gerarJwtCdp(opcoes: OpcoesJwtCdp): string {
  const apiKeyId = opcoes.apiKeyId.trim();
  const segredo = opcoes.apiKeySecret.trim();
  if (!apiKeyId || !segredo) {
    throw new Error('Credenciais CDP incompletas: apiKeyId e apiKeySecret são obrigatórios');
  }

  const agora = opcoes.agoraSegundos ?? Math.floor(Date.now() / 1000);
  const exp = agora + (opcoes.expiraEmSegundos ?? 120);
  const nonce = opcoes.nonce ?? randomBytes(16).toString('hex');

  const payload = {
    sub: apiKeyId,
    iss: 'cdp',
    iat: agora,
    nbf: agora,
    exp,
    uris: [`${opcoes.metodo} ${opcoes.host}${opcoes.caminho}`],
  };

  if (segredo.includes('BEGIN ')) {
    const pem = segredo.replace(/\\n/g, '\n');
    const chave = createPrivateKey(pem);
    if (chave.asymmetricKeyType !== 'ec') {
      throw new Error('Chave PEM CDP inválida: esperado algoritmo EC (P-256 / ES256)');
    }
    const header = { alg: 'ES256', kid: apiKeyId, typ: 'JWT', nonce };
    const entrada = `${codificarBase64UrlJson(header)}.${codificarBase64UrlJson(payload)}`;
    const assinatura = sign('sha256', Buffer.from(entrada, 'utf8'), {
      key: chave,
      dsaEncoding: 'ieee-p1363',
    });
    return `${entrada}.${assinatura.toString('base64url')}`;
  }

  const bytes = Buffer.from(segredo, 'base64');
  if (bytes.length !== 64) {
    throw new Error(
      'Formato de segredo CDP inválido: use chave Ed25519 em base64 (64 bytes) ou PEM EC P-256',
    );
  }

  const chave = createPrivateKey({
    key: {
      kty: 'OKP',
      crv: 'Ed25519',
      d: bytes.subarray(0, 32).toString('base64url'),
      x: bytes.subarray(32, 64).toString('base64url'),
    },
    format: 'jwk',
  });
  const header = { alg: 'EdDSA', kid: apiKeyId, typ: 'JWT', nonce };
  const entrada = `${codificarBase64UrlJson(header)}.${codificarBase64UrlJson(payload)}`;
  const assinatura = sign(null, Buffer.from(entrada, 'utf8'), chave);
  return `${entrada}.${assinatura.toString('base64url')}`;
}

export interface SsmLeitor {
  send(comando: GetParameterCommand): Promise<{ Parameter?: { Value?: string } }>;
}

/**
 * Carrega as credenciais CDP de um parâmetro SecureString do AWS SSM Parameter Store
 * (JSON `{"apiKeyId":"...","apiKeySecret":"..."}`) com cache em memória por instância.
 */
export function criarCarregadorCredenciaisSsm(
  paramName: string,
  ssmClient?: SsmLeitor,
): () => Promise<CredenciaisCdp> {
  const cliente: SsmLeitor = ssmClient ?? new SSMClient({});
  let promessaEmCache: Promise<CredenciaisCdp> | undefined;

  return () => {
    promessaEmCache ??= cliente
      .send(new GetParameterCommand({ Name: paramName, WithDecryption: true }))
      .then((res) => {
        const valor = res.Parameter?.Value;
        if (!valor) {
          throw new Error(`Parâmetro SSM "${paramName}" não retornou valor`);
        }
        let json: unknown;
        try {
          json = JSON.parse(valor);
        } catch {
          throw new Error(`Parâmetro SSM "${paramName}" não contém JSON válido`);
        }
        const parsed = CredenciaisCdpSchema.safeParse(json);
        if (!parsed.success) {
          throw new Error(
            `Parâmetro SSM "${paramName}" deve conter JSON com "apiKeyId" e "apiKeySecret"`,
          );
        }
        return parsed.data;
      })
      .catch((erro: unknown) => {
        // Limpa o cache em caso de erro transitório para permitir nova tentativa.
        promessaEmCache = undefined;
        throw erro;
      });
    return promessaEmCache;
  };
}

/**
 * Monta o callback `createAuthHeaders` esperado pelo `HTTPFacilitatorClient` do `@x402/core`,
 * assinando um JWT fresco para cada operação (`verify`, `settle`, `supported`).
 */
export function criarCreateAuthHeadersCdp(
  urlBase: string,
  obterCredenciais: () => Promise<CredenciaisCdp>,
): NonNullable<FacilitatorConfig['createAuthHeaders']> {
  const parsed = new URL(urlBase);
  const host = parsed.host;
  const caminhoBase = parsed.pathname.replace(/\/$/, '');

  return async () => {
    const credenciais = await obterCredenciais();
    const criarCabecalhos = (metodo: 'GET' | 'POST', sufixo: string): Record<string, string> => ({
      Authorization: `Bearer ${gerarJwtCdp({
        apiKeyId: credenciais.apiKeyId,
        apiKeySecret: credenciais.apiKeySecret,
        metodo,
        host,
        caminho: `${caminhoBase}${sufixo}`,
      })}`,
      'Correlation-Context': CORRELATION_CONTEXT,
    });

    return {
      verify: criarCabecalhos('POST', '/verify'),
      settle: criarCabecalhos('POST', '/settle'),
      supported: criarCabecalhos('GET', '/supported'),
    };
  };
}
