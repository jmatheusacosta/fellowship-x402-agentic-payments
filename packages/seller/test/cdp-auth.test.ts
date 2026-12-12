import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { criarFacilitadorPadrao } from '../src/app.js';
import {
  CDP_FACILITATOR_URL,
  criarCarregadorCredenciaisSsm,
  criarCreateAuthHeadersCdp,
  gerarJwtCdp,
  type SsmLeitor,
} from '../src/cdp-auth.js';
import { lerConfig } from '../src/config.js';

function gerarSegredoEd25519Efemero() {
  const par = generateKeyPairSync('ed25519');
  const jwk = par.privateKey.export({ format: 'jwk' });
  if (!jwk.d || !jwk.x) {
    throw new Error('Falha ao exportar JWK Ed25519 efêmero');
  }
  const combinado = Buffer.concat([
    Buffer.from(jwk.d, 'base64url'),
    Buffer.from(jwk.x, 'base64url'),
  ]);
  return {
    secretBase64: combinado.toString('base64'),
    publicKey: par.publicKey,
  };
}

function decodificarJwt(token: string) {
  const partes = token.split('.');
  expect(partes).toHaveLength(3);
  const [h, p, s] = partes as [string, string, string];
  return {
    header: JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as Record<string, unknown>,
    payload: JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Record<string, unknown>,
    entrada: `${h}.${p}`,
    assinatura: Buffer.from(s, 'base64url'),
  };
}

describe('seller: autenticação JWT da Coinbase CDP', () => {
  it('gera e assina JWT EdDSA válido com chave Ed25519 base64 (64 bytes)', () => {
    const { secretBase64, publicKey } = gerarSegredoEd25519Efemero();
    const token = gerarJwtCdp({
      apiKeyId: 'key-id-ed25519',
      apiKeySecret: secretBase64,
      metodo: 'POST',
      host: 'api.cdp.coinbase.com',
      caminho: '/platform/v2/x402/settle',
      agoraSegundos: 1_700_000_000,
      expiraEmSegundos: 120,
      nonce: '0123456789abcdef0123456789abcdef',
    });

    const { header, payload, entrada, assinatura } = decodificarJwt(token);
    expect(header).toEqual({
      alg: 'EdDSA',
      kid: 'key-id-ed25519',
      typ: 'JWT',
      nonce: '0123456789abcdef0123456789abcdef',
    });
    expect(payload).toEqual({
      sub: 'key-id-ed25519',
      iss: 'cdp',
      iat: 1_700_000_000,
      nbf: 1_700_000_000,
      exp: 1_700_000_120,
      uris: ['POST api.cdp.coinbase.com/platform/v2/x402/settle'],
    });
    expect(verify(null, Buffer.from(entrada, 'utf8'), publicKey, assinatura)).toBe(true);
  });

  it('gera e assina JWT ES256 válido com chave EC P-256 PEM (inclusive com \\n escapado)', () => {
    const par = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pemEscapado = par.privateKey
      .export({ format: 'pem', type: 'pkcs8' })
      .replace(/\n/g, '\\n');

    const token = gerarJwtCdp({
      apiKeyId: 'organizations/org/apiKeys/ec-key',
      apiKeySecret: pemEscapado,
      metodo: 'GET',
      host: 'api.cdp.coinbase.com',
      caminho: '/platform/v2/x402/supported',
      agoraSegundos: 1_700_000_000,
    });

    const { header, payload, entrada, assinatura } = decodificarJwt(token);
    expect(header).toMatchObject({
      alg: 'ES256',
      kid: 'organizations/org/apiKeys/ec-key',
      typ: 'JWT',
    });
    expect(payload.uris).toEqual(['GET api.cdp.coinbase.com/platform/v2/x402/supported']);
    expect(
      verify(
        'sha256',
        Buffer.from(entrada, 'utf8'),
        { key: par.publicKey, dsaEncoding: 'ieee-p1363' },
        assinatura,
      ),
    ).toBe(true);
  });

  it('rejeita credenciais vazias, segredo com tamanho inválido ou PEM não-EC', () => {
    expect(() =>
      gerarJwtCdp({
        apiKeyId: '',
        apiKeySecret: 'abc',
        metodo: 'POST',
        host: 'api.cdp.coinbase.com',
        caminho: '/platform/v2/x402/verify',
      }),
    ).toThrow(/obrigatórios/i);

    expect(() =>
      gerarJwtCdp({
        apiKeyId: 'id',
        apiKeySecret: Buffer.from('curto').toString('base64'),
        metodo: 'POST',
        host: 'api.cdp.coinbase.com',
        caminho: '/platform/v2/x402/verify',
      }),
    ).toThrow(/64 bytes/i);

    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const rsaPem = rsa.privateKey.export({ format: 'pem', type: 'pkcs8' });
    expect(() =>
      gerarJwtCdp({
        apiKeyId: 'id',
        apiKeySecret: rsaPem,
        metodo: 'POST',
        host: 'api.cdp.coinbase.com',
        caminho: '/platform/v2/x402/verify',
      }),
    ).toThrow(/EC/i);
  });

  it('monta cabeçalhos Authorization distintos para verify, settle e supported', async () => {
    const { secretBase64 } = gerarSegredoEd25519Efemero();
    const criarHeaders = criarCreateAuthHeadersCdp(`${CDP_FACILITATOR_URL}/`, () =>
      Promise.resolve({ apiKeyId: 'key-1', apiKeySecret: secretBase64 }),
    );

    const headers = await criarHeaders();
    expect(headers.verify?.Authorization).toMatch(/^Bearer /);
    expect(headers.settle?.Authorization).toMatch(/^Bearer /);
    expect(headers.supported?.Authorization).toMatch(/^Bearer /);

    const verifyJwt = decodificarJwt((headers.verify?.Authorization ?? '').replace('Bearer ', ''));
    const settleJwt = decodificarJwt((headers.settle?.Authorization ?? '').replace('Bearer ', ''));
    const supportedJwt = decodificarJwt(
      (headers.supported?.Authorization ?? '').replace('Bearer ', ''),
    );

    expect(verifyJwt.payload.uris).toEqual(['POST api.cdp.coinbase.com/platform/v2/x402/verify']);
    expect(settleJwt.payload.uris).toEqual(['POST api.cdp.coinbase.com/platform/v2/x402/settle']);
    expect(supportedJwt.payload.uris).toEqual([
      'GET api.cdp.coinbase.com/platform/v2/x402/supported',
    ]);
  });
});

describe('seller: carregador de credenciais CDP via SSM', () => {
  it('busca parâmetro com WithDecryption=true e mantém cache em memória', async () => {
    const send = vi.fn<SsmLeitor['send']>().mockResolvedValue({
      Parameter: { Value: JSON.stringify({ apiKeyId: 'id-ssm', apiKeySecret: 'sec-ssm' }) },
    });
    const carregar = criarCarregadorCredenciaisSsm('/x402/seller/cdp-credentials', { send });

    const primeira = await carregar();
    const segunda = await carregar();
    expect(primeira).toEqual({ apiKeyId: 'id-ssm', apiKeySecret: 'sec-ssm' });
    expect(segunda).toEqual(primeira);
    expect(send).toHaveBeenCalledTimes(1);
    const comando = send.mock.calls[0]?.[0];
    expect(comando?.input).toEqual({
      Name: '/x402/seller/cdp-credentials',
      WithDecryption: true,
    });
  });

  it('limpa o cache em caso de erro e permite nova tentativa', async () => {
    const send = vi
      .fn<SsmLeitor['send']>()
      .mockRejectedValueOnce(new Error('erro transitorio'))
      .mockResolvedValueOnce({
        Parameter: { Value: JSON.stringify({ apiKeyId: 'id-ok', apiKeySecret: 'sec-ok' }) },
      });
    const carregar = criarCarregadorCredenciaisSsm('/x402/seller/cdp', { send });

    await expect(carregar()).rejects.toThrow('erro transitorio');
    await expect(carregar()).resolves.toEqual({ apiKeyId: 'id-ok', apiKeySecret: 'sec-ok' });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('rejeita parâmetro vazio, JSON inválido ou campos ausentes', async () => {
    const vazio: SsmLeitor = { send: () => Promise.resolve({ Parameter: {} }) };
    await expect(criarCarregadorCredenciaisSsm('/x402/vazio', vazio)()).rejects.toThrow(
      /não retornou valor/i,
    );

    const naoJson: SsmLeitor = {
      send: () => Promise.resolve({ Parameter: { Value: '{invalido' } }),
    };
    await expect(criarCarregadorCredenciaisSsm('/x402/invalido', naoJson)()).rejects.toThrow(
      /JSON válido/i,
    );

    const incompleto: SsmLeitor = {
      send: () => Promise.resolve({ Parameter: { Value: JSON.stringify({ apiKeyId: 'so-id' }) } }),
    };
    await expect(criarCarregadorCredenciaisSsm('/x402/incompleto', incompleto)()).rejects.toThrow(
      /apiKeySecret/i,
    );
  });
});

describe('seller: configuração e fábrica do facilitador', () => {
  it('usa URL da CDP por padrão quando credenciais CDP ou SSM estão configuradas', () => {
    const cfgEnv = lerConfig({ CDP_API_KEY_ID: 'id', CDP_API_KEY_SECRET: 'secret' });
    expect(cfgEnv.facilitatorUrl).toBe(CDP_FACILITATOR_URL);
    expect(cfgEnv.cdpCredenciais).toEqual({ apiKeyId: 'id', apiKeySecret: 'secret' });

    const cfgSsm = lerConfig({ CDP_SSM_PARAM_NAME: '/x402/seller/cdp-credentials' });
    expect(cfgSsm.facilitatorUrl).toBe(CDP_FACILITATOR_URL);
    expect(cfgSsm.cdpSsmParamName).toBe('/x402/seller/cdp-credentials');

    const cfgPublico = lerConfig({});
    expect(cfgPublico.facilitatorUrl).toBe('https://x402.org/facilitator');
  });

  it('rejeita credenciais CDP parciais ou nome de parâmetro SSM sem barra inicial', () => {
    expect(() => lerConfig({ CDP_API_KEY_ID: 'so-id' })).toThrow(/informados juntos/i);
    expect(() => lerConfig({ CDP_API_KEY_SECRET: 'so-secret' })).toThrow(/informados juntos/i);
    expect(() => lerConfig({ CDP_SSM_PARAM_NAME: 'sem-barra' })).toThrow(/começar com/i);
  });

  it('instancia HTTPFacilitatorClient para modo público, env CDP e SSM CDP', () => {
    expect(criarFacilitadorPadrao(lerConfig({}))).toBeDefined();
    expect(
      criarFacilitadorPadrao(lerConfig({ CDP_API_KEY_ID: 'id', CDP_API_KEY_SECRET: 'secret' })),
    ).toBeDefined();
    expect(
      criarFacilitadorPadrao(lerConfig({ CDP_SSM_PARAM_NAME: '/x402/seller/cdp-credentials' })),
    ).toBeDefined();
  });
});
