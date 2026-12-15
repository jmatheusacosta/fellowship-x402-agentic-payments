import { KMSClient } from '@aws-sdk/client-kms';
import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';
import {
  criarContaKms,
  criarFetchPagador,
  criarFornecedoresConfiaveis,
  ErroPagamentoBloqueado,
  LedgerOrcamentoMemoria,
  RegistroEventosMemoria,
} from '@app/buyer';
import { OFERTAS_PAGAS, urlExplorer, usdcParaAtomico } from '@app/shared';
import { decodePaymentResponseHeader } from '@x402/fetch';
import { createPublicClient, http } from 'viem';
import { baseSepolia } from 'viem/chains';

const PAY_TO_PADRAO = '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F' as const;

async function criarKmsComRole(region: string, roleArn?: string): Promise<KMSClient> {
  if (!roleArn) {
    return new KMSClient({ region });
  }
  const sts = new STSClient({ region });
  const assumed = await sts.send(
    new AssumeRoleCommand({
      RoleArn: roleArn,
      RoleSessionName: 'buyer-compra-simples',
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

function lerFlag(args: readonly string[], nome: string): string | undefined {
  const idx = args.indexOf(nome);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const confirmar = args.includes('--confirmar');
  const tetoUsdc = lerFlag(args, '--teto') ?? '0.05';
  const payToArg = (lerFlag(args, '--pay-to') ??
    process.env.SELLER_PAY_TO ??
    PAY_TO_PADRAO) as `0x${string}`;
  const flagsComValor = new Set(['--teto', '--pay-to']);
  const urlArg = args.find((a, idx) => {
    const anterior = idx > 0 ? args[idx - 1] : undefined;
    return !a.startsWith('--') && !(anterior && flagsComValor.has(anterior));
  });

  if (!urlArg || !confirmar) {
    console.error(
      'Uso: npx tsx scripts/compra-simples.ts <url-da-rota-paga> --confirmar [--teto 0.05] [--pay-to 0x...]\n' +
        'Variáveis opcionais: PAGAMENTO_ROLE_ARN, BUYER_KMS_KEY_ID, AWS_REGION, SELLER_PAY_TO',
    );
    process.exit(1);
  }

  const url = new URL(urlArg);
  const oferta = OFERTAS_PAGAS.find((o) => o.caminho === url.pathname);
  if (!oferta) {
    throw new Error(
      `Rota "${url.pathname}" não pertence à lista de ofertas confiáveis: ${OFERTAS_PAGAS.map((o) => o.caminho).join(', ')}`,
    );
  }

  const tetoAtomico = usdcParaAtomico(tetoUsdc);
  const region = process.env.AWS_REGION ?? 'us-east-1';
  const keyId = process.env.BUYER_KMS_KEY_ID ?? 'alias/buyer-carteira';
  const roleArn = process.env.PAGAMENTO_ROLE_ARN;

  const kms = await criarKmsComRole(region, roleArn);
  const contaKms = await criarContaKms({ kms, keyId });
  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(process.env.BASE_SEPOLIA_RPC_URL),
  });

  const tarefaId = `compra-simples-${String(Date.now())}`;
  const ledger = new LedgerOrcamentoMemoria();
  const eventos = new RegistroEventosMemoria();
  await ledger.iniciar(tarefaId, tetoAtomico);

  const fornecedores = criarFornecedoresConfiaveis(url.origin, payToArg);
  const fetchPago = criarFetchPagador({
    conta: contaKms,
    ledger,
    eventos,
    tarefaId,
    fornecedores,
    publicClient,
  });

  try {
    const resposta = await fetchPago(url.toString(), { method: oferta.metodo });
    const corpo: unknown = await resposta.json();
    const cabecalhoResp = resposta.headers.get('payment-response');
    const liquidacao = cabecalhoResp ? decodePaymentResponseHeader(cabecalhoResp) : null;
    const saldoFinal = await ledger.saldo(tarefaId);

    console.log(
      JSON.stringify(
        {
          status: resposta.status,
          buyer: contaKms.address,
          txHash: liquidacao?.transaction ?? null,
          explorer: liquidacao?.transaction ? urlExplorer(liquidacao.transaction) : null,
          liquidacao,
          saldo: {
            tetoAtomico: saldoFinal.tetoAtomico.toString(),
            disponivelAtomico: saldoFinal.disponivelAtomico.toString(),
            reservadoAtomico: saldoFinal.reservadoAtomico.toString(),
            gastoAtomico: saldoFinal.gastoAtomico.toString(),
          },
          dados: corpo,
        },
        null,
        2,
      ),
    );
  } catch (erro) {
    if (erro instanceof ErroPagamentoBloqueado) {
      const saldoFinal = await ledger.saldo(tarefaId);
      console.log(
        JSON.stringify(
          {
            bloqueado: true,
            motivo: erro.motivo,
            mensagem: erro.message,
            buyer: contaKms.address,
            saldo: {
              tetoAtomico: saldoFinal.tetoAtomico.toString(),
              disponivelAtomico: saldoFinal.disponivelAtomico.toString(),
              reservadoAtomico: saldoFinal.reservadoAtomico.toString(),
              gastoAtomico: saldoFinal.gastoAtomico.toString(),
            },
            eventos: await eventos.listar(tarefaId),
          },
          null,
          2,
        ),
      );
      process.exitCode = 1;
      return;
    }
    throw erro;
  }
}

await main();
