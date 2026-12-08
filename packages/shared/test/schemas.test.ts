import { describe, expect, it } from 'vitest';
import {
  AgregadorCuponsQuerySchema,
  CatalogoQuerySchema,
  CepSchema,
  EntregasCotacoesReqSchema,
  ItemCarrinhoSchema,
  LojaCuponsAplicaveisReqSchema,
} from '../src/schemas.js';

describe('schemas', () => {
  it('normaliza CEP com ou sem hífen e rejeita formatos inválidos', () => {
    expect(CepSchema.parse('01310-100')).toBe('01310100');
    expect(CepSchema.parse(' 80010100 ')).toBe('80010100');
    expect(() => CepSchema.parse('1234567')).toThrow();
    expect(() => CepSchema.parse('abcdefgh')).toThrow();
  });

  it('valida quantidade inteira entre 1 e 10', () => {
    expect(ItemCarrinhoSchema.parse({ sku: 'fone-bt-x1', quantidade: 1 })).toEqual({
      sku: 'fone-bt-x1',
      quantidade: 1,
    });
    expect(() => ItemCarrinhoSchema.parse({ sku: 'fone-bt-x1', quantidade: 0 })).toThrow();
    expect(() => ItemCarrinhoSchema.parse({ sku: 'fone-bt-x1', quantidade: 11 })).toThrow();
    expect(() => ItemCarrinhoSchema.parse({ sku: 'fone-bt-x1', quantidade: 1.5 })).toThrow();
  });

  it('valida consultas opcionais de catálogo e agregador', () => {
    expect(CatalogoQuerySchema.parse({})).toEqual({});
    expect(CatalogoQuerySchema.parse({ sku: 'mouse-m3', cep: '01310-100' })).toEqual({
      sku: 'mouse-m3',
      cep: '01310100',
    });
    expect(AgregadorCuponsQuerySchema.parse({ loja: 'loja-b' })).toEqual({ loja: 'loja-b' });
    expect(() => AgregadorCuponsQuerySchema.parse({ loja: 'loja-x' })).toThrow();
  });

  it('valida requisição de cupons aplicáveis da loja', () => {
    const req = LojaCuponsAplicaveisReqSchema.parse({
      loja: 'loja-b',
      itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
      perfil: { primeiraCompraEm: ['loja-b'] },
    });
    expect(req.loja).toBe('loja-b');
    expect(() =>
      LojaCuponsAplicaveisReqSchema.parse({
        loja: 'loja-b',
        itens: [],
        perfil: { primeiraCompraEm: [] },
      }),
    ).toThrow();
  });

  it('limita /entregas/cotacoes a no máximo 3 ofertas', () => {
    const oferta = {
      loja: 'loja-a' as const,
      itens: [{ sku: 'fone-bt-x1' as const, quantidade: 1 }],
    };
    expect(
      EntregasCotacoesReqSchema.parse({
        cep: '01310-100',
        ofertas: [oferta, oferta, oferta],
      }).cep,
    ).toBe('01310100');

    expect(() =>
      EntregasCotacoesReqSchema.parse({
        cep: '01310100',
        ofertas: [oferta, oferta, oferta, oferta],
      }),
    ).toThrow();
  });
});
