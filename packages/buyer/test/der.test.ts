import { describe, expect, it } from 'vitest';
import {
  SECP256K1_HALF_N,
  SECP256K1_N,
  extrairAssinaturaDer,
  extrairPontoNaoComprimidoSpki,
  normalizarS,
} from '../src/carteira/der.js';

describe('carteira/der', () => {
  it('extrai ponto não comprimido de 65 bytes de uma chave SPKI DER válida', () => {
    // Cabeçalho SPKI secp256k1 padrão (23 bytes) + 65 bytes de ponto (0x04 + 64 bytes)
    const pontoEsperado = new Uint8Array(65);
    pontoEsperado[0] = 0x04;
    pontoEsperado[1] = 0xab;
    pontoEsperado[64] = 0xcd;

    const cabecalhoSpki = Uint8Array.from([
      0x30, 0x56, 0x30, 0x10, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x05,
      0x2b, 0x81, 0x04, 0x00, 0x0a, 0x03, 0x42, 0x00,
    ]);
    const spki = new Uint8Array(cabecalhoSpki.length + pontoEsperado.length);
    spki.set(cabecalhoSpki, 0);
    spki.set(pontoEsperado, cabecalhoSpki.length);

    expect(extrairPontoNaoComprimidoSpki(spki)).toEqual(pontoEsperado);
  });

  it('rejeita SPKI truncado ou sem prefixo 0x04', () => {
    expect(() => extrairPontoNaoComprimidoSpki(new Uint8Array([0x30, 0x02]))).toThrow();
    expect(() => extrairPontoNaoComprimidoSpki(new Uint8Array([0x02, 0x01, 0x00]))).toThrow();
  });

  it('extrai r e s de uma assinatura ECDSA DER (incluindo padding 0x00 de sinal)', () => {
    // r = 0x8001... (33 bytes com 0x00), s = 0x01
    const rBytes = new Uint8Array(33);
    rBytes[0] = 0x00;
    rBytes[1] = 0x80;
    rBytes[32] = 0x01;

    const der = Uint8Array.from([
      0x30,
      2 + rBytes.length + 3,
      0x02,
      rBytes.length,
      ...rBytes,
      0x02,
      0x01,
      0x02,
    ]);

    const { r, s } = extrairAssinaturaDer(der);
    expect(r).toBe((0x80n << 248n) + 1n);
    expect(s).toBe(2n);
  });

  it('normaliza s alto para metade inferior conforme EIP-2', () => {
    const sBaixo = SECP256K1_HALF_N;
    expect(normalizarS(sBaixo)).toBe(sBaixo);

    const sAlto = SECP256K1_HALF_N + 1n;
    const normalizado = normalizarS(sAlto);
    expect(normalizado).toBe(SECP256K1_N - sAlto);
    expect(normalizado).toBeLessThanOrEqual(SECP256K1_HALF_N);
  });

  it('rejeita assinatura DER com r ou s fora do intervalo válido', () => {
    const derZero = Uint8Array.from([0x30, 0x06, 0x02, 0x01, 0x00, 0x02, 0x01, 0x01]);
    expect(() => extrairAssinaturaDer(derZero)).toThrow();
  });
});
