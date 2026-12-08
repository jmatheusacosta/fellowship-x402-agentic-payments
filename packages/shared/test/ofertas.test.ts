import { describe, expect, it } from 'vitest';
import { OFERTAS_PAGAS, OFERTAS_PAGAS_POR_ID } from '../src/ofertas.js';
import { REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA } from '../src/rede.js';

describe('ofertas pagas', () => {
  it('centraliza os preços em USDC e unidades atômicas bigint', () => {
    expect(OFERTAS_PAGAS).toHaveLength(3);
    expect(OFERTAS_PAGAS_POR_ID['agregador-cupons'].precoAtomico).toBe(10000n);
    expect(OFERTAS_PAGAS_POR_ID['loja-cupons-aplicaveis'].precoAtomico).toBe(30000n);
    expect(OFERTAS_PAGAS_POR_ID['entregas-cotacoes'].precoAtomico).toBe(20000n);
  });

  it('usa a rede Base Sepolia e o USDC configurados em todas as ofertas', () => {
    for (const oferta of OFERTAS_PAGAS) {
      expect(oferta.rede).toBe(REDE_BASE_SEPOLIA);
      expect(oferta.ativo).toBe(USDC_BASE_SEPOLIA);
    }
  });
});
