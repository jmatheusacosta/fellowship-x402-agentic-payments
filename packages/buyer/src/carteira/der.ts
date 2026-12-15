export const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export const SECP256K1_HALF_N = SECP256K1_N >> 1n;

interface ElementoDer {
  tag: number;
  conteudo: Uint8Array;
  proximoOffset: number;
}

function lerElementoDer(bytes: Uint8Array, offset: number): ElementoDer {
  const tag = bytes[offset];
  const tamanhoInicial = bytes[offset + 1];
  if (tag === undefined || tamanhoInicial === undefined) {
    throw new Error('DER truncado ao ler cabeçalho');
  }

  let tamanho = tamanhoInicial;
  let inicioConteudo = offset + 2;

  if ((tamanhoInicial & 0x80) !== 0) {
    const numBytesTamanho = tamanhoInicial & 0x7f;
    if (numBytesTamanho === 0 || numBytesTamanho > 4) {
      throw new Error('Tamanho DER inválido');
    }
    tamanho = 0;
    for (let i = 0; i < numBytesTamanho; i += 1) {
      const b = bytes[offset + 2 + i];
      if (b === undefined) {
        throw new Error('DER truncado ao ler tamanho multibyte');
      }
      tamanho = (tamanho << 8) | b;
    }
    inicioConteudo = offset + 2 + numBytesTamanho;
  }

  const fim = inicioConteudo + tamanho;
  if (fim > bytes.length) {
    throw new Error('DER truncado além do tamanho do buffer');
  }

  return {
    tag,
    conteudo: bytes.subarray(inicioConteudo, fim),
    proximoOffset: fim,
  };
}

function bytesParaBigInt(bytes: Uint8Array): bigint {
  if (bytes.length === 0) {
    throw new Error('INTEGER DER vazio');
  }
  let hex = '0x';
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0');
  }
  return BigInt(hex);
}

/** Extrai o ponto público não comprimido (65 bytes, prefixo 0x04) de uma chave SPKI DER. */
export function extrairPontoNaoComprimidoSpki(spki: Uint8Array): Uint8Array {
  const seqPrincipal = lerElementoDer(spki, 0);
  if (seqPrincipal.tag !== 0x30 || seqPrincipal.proximoOffset !== spki.length) {
    throw new Error('SPKI inválido: esperado SEQUENCE raiz');
  }

  const algoritmo = lerElementoDer(seqPrincipal.conteudo, 0);
  if (algoritmo.tag !== 0x30) {
    throw new Error('SPKI inválido: esperado AlgorithmIdentifier SEQUENCE');
  }

  const bitString = lerElementoDer(seqPrincipal.conteudo, algoritmo.proximoOffset);
  if (bitString.tag !== 0x03 || bitString.proximoOffset !== seqPrincipal.conteudo.length) {
    throw new Error('SPKI inválido: esperado BIT STRING da chave pública');
  }
  if (bitString.conteudo[0] !== 0x00) {
    throw new Error('SPKI inválido: BIT STRING com bits não alinhados');
  }

  const ponto = bitString.conteudo.subarray(1);
  if (ponto.length !== 65 || ponto[0] !== 0x04) {
    throw new Error('SPKI inválido: esperado ponto EC não comprimido de 65 bytes (0x04...)');
  }
  return ponto;
}

/** Extrai (r, s) de uma assinatura ECDSA codificada em ASN.1 DER. */
export function extrairAssinaturaDer(der: Uint8Array): { r: bigint; s: bigint } {
  const seq = lerElementoDer(der, 0);
  if (seq.tag !== 0x30 || seq.proximoOffset !== der.length) {
    throw new Error('Assinatura DER inválida: esperado SEQUENCE raiz');
  }

  const elemR = lerElementoDer(seq.conteudo, 0);
  if (elemR.tag !== 0x02) {
    throw new Error('Assinatura DER inválida: esperado INTEGER para r');
  }

  const elemS = lerElementoDer(seq.conteudo, elemR.proximoOffset);
  if (elemS.tag !== 0x02 || elemS.proximoOffset !== seq.conteudo.length) {
    throw new Error('Assinatura DER inválida: esperado INTEGER para s');
  }

  const r = bytesParaBigInt(elemR.conteudo);
  const s = bytesParaBigInt(elemS.conteudo);

  if (r <= 0n || r >= SECP256K1_N || s <= 0n || s >= SECP256K1_N) {
    throw new Error('Assinatura DER inválida: r ou s fora do intervalo secp256k1');
  }

  return { r, s };
}

/** Normaliza s para a metade inferior da ordem da curva (EIP-2). */
export function normalizarS(s: bigint): bigint {
  return s > SECP256K1_HALF_N ? SECP256K1_N - s : s;
}
