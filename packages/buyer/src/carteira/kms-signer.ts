import { GetPublicKeyCommand, type KMSClient, SignCommand } from '@aws-sdk/client-kms';
import {
  type Address,
  type Hex,
  getAddress,
  hashMessage,
  hashTypedData,
  hexToBytes,
  keccak256,
  recoverAddress,
  serializeSignature,
  toHex,
} from 'viem';
import { type CustomSource, type LocalAccount, toAccount } from 'viem/accounts';
import { extrairAssinaturaDer, extrairPontoNaoComprimidoSpki, normalizarS } from './der.js';

export interface ParametrosContaKms {
  kms: Pick<KMSClient, 'send'>;
  keyId: string;
}

/** Deriva o endereço Ethereum checksummed a partir de uma chave pública secp256k1 no AWS KMS. */
export async function obterEnderecoKms(
  kms: Pick<KMSClient, 'send'>,
  keyId: string,
): Promise<Address> {
  const resposta = await kms.send(new GetPublicKeyCommand({ KeyId: keyId }));
  if (!resposta.PublicKey) {
    throw new Error('AWS KMS GetPublicKey não retornou PublicKey');
  }
  const ponto = extrairPontoNaoComprimidoSpki(resposta.PublicKey);
  const hash = keccak256(ponto.subarray(1));
  return getAddress(`0x${hash.slice(-40)}`);
}

async function assinarDigestKms(
  kms: Pick<KMSClient, 'send'>,
  keyId: string,
  digest: Hex,
  enderecoEsperado: Address,
): Promise<Hex> {
  const resposta = await kms.send(
    new SignCommand({
      KeyId: keyId,
      Message: hexToBytes(digest),
      MessageType: 'DIGEST',
      SigningAlgorithm: 'ECDSA_SHA_256',
    }),
  );
  if (!resposta.Signature) {
    throw new Error('AWS KMS Sign não retornou Signature');
  }

  const { r, s: sBruto } = extrairAssinaturaDer(resposta.Signature);
  const s = normalizarS(sBruto);
  const rHex = toHex(r, { size: 32 });
  const sHex = toHex(s, { size: 32 });

  for (const yParity of [0, 1] as const) {
    const assinatura = serializeSignature({ r: rHex, s: sHex, yParity });
    const recuperado = await recoverAddress({ hash: digest, signature: assinatura });
    if (recuperado.toLowerCase() === enderecoEsperado.toLowerCase()) {
      return assinatura;
    }
  }

  throw new Error('Não foi possível recuperar o endereço KMS esperado a partir da assinatura');
}

/** Cria uma conta viem que assina apenas mensagens e EIP-712 via AWS KMS (sem chave privada local). */
export async function criarContaKms({
  kms,
  keyId,
}: ParametrosContaKms): Promise<LocalAccount<'kms'>> {
  const address = await obterEnderecoKms(kms, keyId);

  const source: CustomSource = {
    address,
    async signMessage({ message }) {
      return assinarDigestKms(kms, keyId, hashMessage(message), address);
    },
    async signTypedData(typedData) {
      return assinarDigestKms(kms, keyId, hashTypedData(typedData), address);
    },
    signTransaction() {
      return Promise.reject(
        new Error('signTransaction não suportado: o buyer só assina autorizações EIP-3009'),
      );
    },
  };

  return {
    ...toAccount(source),
    source: 'kms',
  };
}
