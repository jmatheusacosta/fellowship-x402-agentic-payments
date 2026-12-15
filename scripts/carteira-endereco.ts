import { KMSClient } from '@aws-sdk/client-kms';
import { obterEnderecoKms } from '@app/buyer';
import { USDC_BASE_SEPOLIA, atomicoParaUsdc } from '@app/shared';
import { createPublicClient, erc20Abi, http } from 'viem';
import { baseSepolia } from 'viem/chains';

async function main(): Promise<void> {
  const region = process.env.AWS_REGION ?? 'us-east-1';
  const keyId = process.env.BUYER_KMS_KEY_ID ?? 'alias/buyer-carteira';
  const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL;

  const kms = new KMSClient({ region });
  const endereco = await obterEnderecoKms(kms, keyId);

  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(rpcUrl),
  });

  const saldoAtomico = await publicClient.readContract({
    address: USDC_BASE_SEPOLIA,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [endereco],
  });

  console.log(
    JSON.stringify(
      {
        keyId,
        endereco,
        rede: 'Base Sepolia (eip155:84532)',
        saldoUsdc: atomicoParaUsdc(saldoAtomico),
        saldoAtomico: saldoAtomico.toString(),
      },
      null,
      2,
    ),
  );
}

await main();
