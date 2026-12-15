import { GetPublicKeyCommand, type KMSClient, SignCommand } from '@aws-sdk/client-kms';
import { REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA } from '@app/shared';
import { hexToBytes, recoverMessageAddress, recoverTypedDataAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount, sign } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { SECP256K1_HALF_N, SECP256K1_N } from '../src/carteira/der.js';
import { criarContaKms } from '../src/carteira/kms-signer.js';

function intParaDer(valor: bigint): Uint8Array {
  let hex = valor.toString(16);
  if (hex.length % 2 !== 0) {
    hex = `0${hex}`;
  }
  const bytes = hexToBytes(`0x${hex}`);
  if ((bytes[0] ?? 0) >= 0x80) {
    const comZero = new Uint8Array(bytes.length + 1);
    comZero[0] = 0x00;
    comZero.set(bytes, 1);
    return comZero;
  }
  return bytes;
}

function codificarAssinaturaDer(r: bigint, s: bigint): Uint8Array {
  const rDer = intParaDer(r);
  const sDer = intParaDer(s);
  const total = 2 + rDer.length + 2 + sDer.length;
  return Uint8Array.from([0x30, total, 0x02, rDer.length, ...rDer, 0x02, sDer.length, ...sDer]);
}

function criarSpkiSecp256k1(publicKeyHex: `0x${string}`): Uint8Array {
  const ponto = hexToBytes(publicKeyHex);
  const cabecalho = Uint8Array.from([
    0x30, 0x56, 0x30, 0x10, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x05, 0x2b,
    0x81, 0x04, 0x00, 0x0a, 0x03, 0x42, 0x00,
  ]);
  const spki = new Uint8Array(cabecalho.length + ponto.length);
  spki.set(cabecalho, 0);
  spki.set(ponto, cabecalho.length);
  return spki;
}

function criarKmsSimulado(forcarSAlto = false) {
  const chaveEfemera = generatePrivateKey();
  const contaReal = privateKeyToAccount(chaveEfemera);
  const spki = criarSpkiSecp256k1(contaReal.publicKey);
  let getPublicKeyChamadas = 0;

  const kms: Pick<KMSClient, 'send'> = {
    async send(command: unknown) {
      if (command instanceof GetPublicKeyCommand) {
        getPublicKeyChamadas += 1;
        return { PublicKey: spki };
      }
      if (command instanceof SignCommand) {
        const msg = command.input.Message;
        if (!msg) {
          throw new Error('Digest ausente');
        }
        const hashHex: `0x${string}` = `0x${Buffer.from(msg).toString('hex')}`;
        const sig = await sign({ hash: hashHex, privateKey: chaveEfemera });
        const r = BigInt(sig.r);
        let s = BigInt(sig.s);
        if (forcarSAlto && s <= SECP256K1_HALF_N) {
          s = SECP256K1_N - s;
        }
        return { Signature: codificarAssinaturaDer(r, s) };
      }
      throw new Error('Comando KMS não suportado no simulador');
    },
  };

  return {
    kms,
    enderecoEsperado: contaReal.address,
    getChamadasPublicKey: () => getPublicKeyChamadas,
  };
}

describe('carteira/kms-signer', () => {
  it('deriva o endereço correto e assina EIP-712 TransferWithAuthorization com s normalizado', async () => {
    const { kms, enderecoEsperado, getChamadasPublicKey } = criarKmsSimulado(true);
    const conta = await criarContaKms({ kms, keyId: 'alias/buyer-carteira' });

    expect(conta.address).toBe(enderecoEsperado);
    expect(getChamadasPublicKey()).toBe(1);

    const typedData = {
      domain: {
        name: 'USDC',
        version: '2',
        chainId: 84532,
        verifyingContract: USDC_BASE_SEPOLIA,
      },
      types: {
        TransferWithAuthorization: [
          { name: 'from', type: 'address' },
          { name: 'to', type: 'address' },
          { name: 'value', type: 'uint256' },
          { name: 'validAfter', type: 'uint256' },
          { name: 'validBefore', type: 'uint256' },
          { name: 'nonce', type: 'bytes32' },
        ],
      },
      primaryType: 'TransferWithAuthorization' as const,
      message: {
        from: conta.address,
        to: '0x0000000000000000000000000000000000000042' as const,
        value: 10000n,
        validAfter: 0n,
        validBefore: 1800000000n,
        nonce: '0x0000000000000000000000000000000000000000000000000000000000000001' as const,
      },
    };

    const assinatura = await conta.signTypedData(typedData);
    const recuperado = await recoverTypedDataAddress({ ...typedData, signature: assinatura });
    expect(recuperado).toBe(enderecoEsperado);

    // Garante que s na assinatura final (bytes 32..64) está normalizado (<= n/2)
    const sFinal = BigInt(`0x${assinatura.slice(66, 130)}`);
    expect(sFinal).toBeLessThanOrEqual(SECP256K1_HALF_N);
    expect(REDE_BASE_SEPOLIA).toBe('eip155:84532');
  });

  it('assina mensagens simples e bloqueia signTransaction', async () => {
    const { kms, enderecoEsperado } = criarKmsSimulado(false);
    const conta = await criarContaKms({ kms, keyId: 'alias/buyer-carteira' });

    const sig = await conta.signMessage({ message: 'x402-teste' });
    const recuperado = await recoverMessageAddress({ message: 'x402-teste', signature: sig });
    expect(recuperado).toBe(enderecoEsperado);

    await expect(
      conta.signTransaction({
        to: enderecoEsperado,
        value: 0n,
        chainId: 84532,
      }),
    ).rejects.toThrow(/não suportado/);
  });
});
