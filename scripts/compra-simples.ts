import { KMSClient } from '@aws-sdk/client-kms';
import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';
import { criarContaKms } from '@app/buyer';
import { OFERTAS_PAGAS, REDE_BASE_SEPOLIA, urlExplorer } from '@app/shared';
import { toClientEvmSigner } from '@x402/evm';
import { ExactEvmScheme } from '@x402/evm/exact/client';
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { createPublicClient, http } from 'viem';
import { baseSepolia } from 'viem/chains';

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

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const confirmar = args.includes('--confirmar');
  const urlArg = args.find((a) => !a.startsWith('--'));

  if (!urlArg || !confirmar) {
    console.error(
      'Uso: npx tsx scripts/compra-simples.ts <url-da-rota-paga> --confirmar\n' +
        'Variáveis opcionais: PAGAMENTO_ROLE_ARN, BUYER_KMS_KEY_ID, AWS_REGION',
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

  const region = process.env.AWS_REGION ?? 'us-east-1';
  const keyId = process.env.BUYER_KMS_KEY_ID ?? 'alias/buyer-carteira';
  const roleArn = process.env.PAGAMENTO_ROLE_ARN;

  const kms = await criarKmsComRole(region, roleArn);
  const contaKms = await criarContaKms({ kms, keyId });
  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(process.env.BASE_SEPOLIA_RPC_URL),
  });
  const signer = toClientEvmSigner(contaKms, publicClient);

  const client = new x402Client().register(REDE_BASE_SEPOLIA, new ExactEvmScheme(signer));
  const fetchPago = wrapFetchWithPayment(fetch, client);

  const resposta = await fetchPago(url.toString(), { method: oferta.metodo });
  const corpo: unknown = await resposta.json();
  const cabecalhoResp = resposta.headers.get('payment-response');
  const liquidacao = cabecalhoResp ? decodePaymentResponseHeader(cabecalhoResp) : null;
  const cabecalhoReq = resposta.headers.get('payment-required');
  const reqDecodificado: unknown = cabecalhoReq
    ? JSON.parse(Buffer.from(cabecalhoReq, 'base64').toString('utf8'))
    : null;

  console.log(
    JSON.stringify(
      {
        status: resposta.status,
        buyer: contaKms.address,
        txHash: liquidacao?.transaction ?? null,
        explorer: liquidacao?.transaction ? urlExplorer(liquidacao.transaction) : null,
        liquidacao,
        ...(resposta.status !== 200 && reqDecodificado ? { paymentRequired: reqDecodificado } : {}),
        dados: corpo,
      },
      null,
      2,
    ),
  );
}

await main();
