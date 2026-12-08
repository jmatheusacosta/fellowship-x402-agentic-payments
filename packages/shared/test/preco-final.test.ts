import { describe, expect, it } from 'vitest';
import { precoFinalReal } from '../src/regras/preco-final.js';

describe('oráculo precoFinalReal (cenários canônicos)', () => {
  const dataRef = '2026-12-07';

  it('C1: fone-bt-x1 para SP com primeira compra na loja-b → loja-a (20000) vence loja-b (20800)', () => {
    const itens = [{ sku: 'fone-bt-x1' as const, quantidade: 1 }];
    const perfil = { primeiraCompraEm: ['loja-b' as const] };

    const a = precoFinalReal({
      loja: 'loja-a',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '01310-100',
      dataRef,
    });
    const b = precoFinalReal({
      loja: 'loja-b',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '01310-100',
      dataRef,
    });

    expect(a).toEqual({ subtotal: 20000, desconto: 0, frete: 0, total: 20000, cupom: null });
    expect(b).toEqual({
      subtotal: 20000,
      desconto: 2000,
      frete: 2800,
      total: 20800,
      cupom: 'BEMVINDO10',
    });
    expect(a.total).toBeLessThan(b.total);
  });

  it('C1b: fone-bt-x1 para Curitiba (Sul) com primeira compra na loja-b → loja-b (19500) vence', () => {
    const itens = [{ sku: 'fone-bt-x1' as const, quantidade: 1 }];
    const perfil = { primeiraCompraEm: ['loja-b' as const] };

    const a = precoFinalReal({
      loja: 'loja-a',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '80010-000',
      dataRef,
    });
    const b = precoFinalReal({
      loja: 'loja-b',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '80010-000',
      dataRef,
    });

    expect(b.total).toBe(19500);
    expect(b.total).toBeLessThan(a.total);
  });

  it('C1c: fone-bt-x1 para retirada com primeira compra na loja-b → loja-b (18000) vence', () => {
    const b = precoFinalReal({
      loja: 'loja-b',
      itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
      perfil: { primeiraCompraEm: ['loja-b'] },
      modalidade: 'retirada',
      dataRef,
    });

    expect(b).toEqual({
      subtotal: 20000,
      desconto: 2000,
      frete: 0,
      total: 18000,
      cupom: 'BEMVINDO10',
    });
  });

  it('C3: mouse-m3 para SP → loja-c (8900) vence sem cupons aplicáveis', () => {
    const itens = [{ sku: 'mouse-m3' as const, quantidade: 1 }];
    const perfil = { primeiraCompraEm: ['loja-a' as const, 'loja-b' as const, 'loja-c' as const] };

    const a = precoFinalReal({
      loja: 'loja-a',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '01310100',
      dataRef,
    });
    const b = precoFinalReal({
      loja: 'loja-b',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '01310100',
      dataRef,
    });
    const c = precoFinalReal({
      loja: 'loja-c',
      itens,
      perfil,
      modalidade: 'entrega',
      cep: '01310100',
      dataRef,
    });

    expect(c.total).toBe(8900);
    expect(c.cupom).toBeNull();
    expect(a.total).toBe(9000);
    expect(b.total).toBe(12300);
  });

  it('exige CEP quando modalidade é entrega', () => {
    expect(() =>
      precoFinalReal({
        loja: 'loja-a',
        itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
        perfil: { primeiraCompraEm: [] },
        modalidade: 'entrega',
        dataRef,
      }),
    ).toThrow(/CEP/);
  });
});
