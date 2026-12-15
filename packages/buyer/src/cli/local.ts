import { pathToFileURL } from 'node:url';
import { KMSClient } from '@aws-sdk/client-kms';
import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';
import { encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http';
import type { PaymentRequired, SettleResponse } from '@x402/core/types';
import {
  cotarFrete,
  cuponsPublicos,
  melhorCupom,
  montarCatalogo,
  OFERTAS_PAGAS,
  REDE_BASE_SEPOLIA,
  type LojaId,
  type Sku,
  USDC_BASE_SEPOLIA,
  usdcParaAtomico,
} from '@app/shared';
import { createPublicClient, http } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { BedrockModelo, type ModeloLinguagem } from '../agente/modelo.js';
import { executarTarefa } from '../agente/orquestrador.js';
import { criarContaKms } from '../carteira/kms-signer.js';
import { RegistroEventosMemoria } from '../orcamento/eventos.js';
import { LedgerOrcamentoMemoria } from '../orcamento/ledger-memoria.js';

const SELLER_URL_PADRAO = 'https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com';
const PAY_TO_PADRAO = '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F' as const;

export interface ArgsCliLocal {
  readonly pedido: string;
  readonly tetoUsdc: string;
  readonly simular: boolean;
  readonly sellerUrl: string;
  readonly payTo: `0x${string}`;
  readonly modelId: string | undefined;
}

function lerValorFlag(args: readonly string[], nome: string): string | undefined {
  const idx = args.indexOf(nome);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

/** Faz o parsing dos argumentos da CLI local (`npm run agente:local -- ...`). */
export function parsearArgsCli(argv: readonly string[]): ArgsCliLocal {
  const flagsComValor = new Set(['--teto', '--seller-url', '--pay-to', '--model']);
  const simular = argv.includes('--simular');
  const tetoUsdc = lerValorFlag(argv, '--teto') ?? '0.05';
  const sellerUrl =
    lerValorFlag(argv, '--seller-url') ?? process.env.SELLER_API_URL ?? SELLER_URL_PADRAO;
  const payTo = (lerValorFlag(argv, '--pay-to') ??
    process.env.SELLER_PAY_TO ??
    PAY_TO_PADRAO) as `0x${string}`;
  const modelId = lerValorFlag(argv, '--model') ?? process.env.BEDROCK_MODEL_ID;

  const partesPedido = argv.filter((arg, idx) => {
    const anterior = idx > 0 ? argv[idx - 1] : undefined;
    return !arg.startsWith('--') && !(anterior && flagsComValor.has(anterior));
  });

  const pedido = partesPedido.join(' ').trim();
  if (!pedido) {
    throw new Error(
      'Uso: npm run agente:local -- --teto 0.05 [--simular] "<pedido>"\n' +
        'Opções: --teto <usdc>, --simular, --seller-url <url>, --pay-to <0x...>, --model <id>',
    );
  }

  return {
    pedido,
    tetoUsdc,
    simular,
    sellerUrl,
    payTo,
    modelId,
  };
}

/**
 * Cria um seller x402 em processo com facilitador simulado (sem gastar USDC nem chamar AWS).
 */
export function criarSellerSimuladoFetch(
  payTo: `0x${string}`,
  buyerAddress: `0x${string}`,
): typeof fetch {
  let seqTx = 0;

  return async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);

    if (url.pathname === '/catalogo') {
      const sku = (url.searchParams.get('sku') as Sku | null) ?? undefined;
      const cep = url.searchParams.get('cep') ?? undefined;
      return new Response(JSON.stringify({ ofertas: montarCatalogo({ sku, cep }) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.pathname === '/ofertas') {
      return new Response(JSON.stringify({ ofertas: OFERTAS_PAGAS }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    const oferta = OFERTAS_PAGAS.find((o) => o.caminho === url.pathname);
    if (!oferta) {
      return new Response(JSON.stringify({ erro: 'Rota não encontrada' }), { status: 404 });
    }

    if (!req.headers.has('payment-signature')) {
      const payReq: PaymentRequired = {
        x402Version: 2,
        error: 'Payment required',
        resource: {
          url: req.url,
          description: `Simulação local (${oferta.id})`,
          mimeType: 'application/json',
        },
        accepts: [
          {
            scheme: 'exact',
            network: REDE_BASE_SEPOLIA,
            amount: oferta.precoAtomico.toString(),
            asset: USDC_BASE_SEPOLIA,
            payTo,
            maxTimeoutSeconds: 300,
            extra: { name: 'USDC', version: '2' },
          },
        ],
      };

      return new Response(JSON.stringify(payReq), {
        status: 402,
        headers: {
          'content-type': 'application/json',
          'payment-required': encodePaymentRequiredHeader(payReq),
        },
      });
    }

    seqTx += 1;
    const settle: SettleResponse = {
      success: true,
      transaction: `0xsimulacao_${String(seqTx)}`,
      network: REDE_BASE_SEPOLIA,
      payer: buyerAddress,
    };

    let dados: unknown = {};
    if (url.pathname === '/agregador/cupons') {
      const sku = (url.searchParams.get('sku') as Sku | null) ?? undefined;
      const loja = (url.searchParams.get('loja') as LojaId | null) ?? undefined;
      dados = cuponsPublicos({ sku, loja });
    } else if (url.pathname === '/loja/cupons/aplicaveis') {
      const body = (await req.json()) as Parameters<typeof melhorCupom>[0];
      dados = melhorCupom(body);
    } else if (url.pathname === '/entregas/cotacoes') {
      const body = (await req.json()) as {
        cep: string;
        ofertas: Parameters<typeof cotarFrete>[1];
      };
      dados = cotarFrete(body.cep, body.ofertas);
    }

    return new Response(JSON.stringify(dados), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'payment-response': encodePaymentResponseHeader(settle),
      },
    });
  };
}

async function criarKmsComRole(region: string, roleArn?: string): Promise<KMSClient> {
  if (!roleArn) {
    return new KMSClient({ region });
  }
  const sts = new STSClient({ region });
  const assumed = await sts.send(
    new AssumeRoleCommand({
      RoleArn: roleArn,
      RoleSessionName: 'buyer-agente-local',
    }),
  );
  const creds = assumed.Credentials;
  if (!creds?.AccessKeyId || !creds.SecretAccessKey || !creds.SessionToken) {
    throw new Error('STS AssumeRole não retornou credenciais temporárias válidas');
  }
  return new KMSClient({
    region,
    credentials: {
      accessKeyId: creds.AccessKeyId,
      secretAccessKey: creds.SecretAccessKey,
      sessionToken: creds.SessionToken,
    },
  });
}

export async function executarCliLocal(
  argv: readonly string[],
  modeloOverride?: ModeloLinguagem,
): Promise<void> {
  const args = parsearArgsCli(argv);
  const tetoAtomico = usdcParaAtomico(args.tetoUsdc);
  const region = process.env.AWS_REGION ?? 'us-east-1';

  const conta = args.simular
    ? privateKeyToAccount(generatePrivateKey())
    : await criarContaKms({
        kms: await criarKmsComRole(region, process.env.PAGAMENTO_ROLE_ARN),
        keyId: process.env.BUYER_KMS_KEY_ID ?? 'alias/buyer-carteira',
      });

  if (args.simular) {
    console.log(
      '⚠️  [MODO SIMULADO] Seller em processo + conta efêmera em memória. Nenhum USDC real ou KMS foi usado.\n',
    );
  }

  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(process.env.BASE_SEPOLIA_RPC_URL),
  });

  const modelo =
    modeloOverride ??
    new BedrockModelo({
      region,
      ...(args.modelId ? { modelId: args.modelId } : {}),
    });

  const ledger = new LedgerOrcamentoMemoria();
  const eventos = new RegistroEventosMemoria();
  const tarefaId = `cli-${String(Date.now())}`;

  const resultado = await executarTarefa({
    tarefaId,
    pedido: args.pedido,
    tetoAtomico,
    deps: {
      modelo,
      conta,
      sellerBaseUrl: args.simular ? 'http://seller.simulado.local' : args.sellerUrl,
      payToEsperado: args.payTo,
      ledger,
      eventos,
      publicClient,
      ...(args.simular ? { fetchImpl: criarSellerSimuladoFetch(args.payTo, conta.address) } : {}),
    },
  });

  console.log(resultado.resposta);
  console.log('\n--- Resumo técnico ---');
  console.log(
    JSON.stringify(
      {
        modo: args.simular ? 'SIMULADO' : 'REAL',
        tarefaId: resultado.tarefaId,
        buyer: conta.address,
        voltas: resultado.voltas,
        totalGastoUsdc: resultado.totalGastoUsdc,
        ferramentas: resultado.ferramentasChamadas.map((f) => ({
          volta: f.volta,
          nome: f.nome,
          erro: f.erro,
        })),
      },
      null,
      2,
    ),
  );
}

const ehEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (ehEntrypoint) {
  await executarCliLocal(process.argv.slice(2));
}
