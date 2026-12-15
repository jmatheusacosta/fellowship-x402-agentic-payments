import { describe, expect, it } from 'vitest';
import { montarCatalogo } from '../src/regras/catalogo.js';

describe('catálogo público', () => {
  it('lista todos os produtos quando sku não é informado', () => {
    const itens = montarCatalogo({ atualizadoEm: '2026-12-07T03:00:00Z' });
    expect(itens).toHaveLength(5);
    expect(itens[0]?.atualizadoEm).toBe('2026-12-07T03:00:00Z');
  });

  it('filtra por sku e avalia frete grátis para o CEP informado', () => {
    const [fone] = montarCatalogo({
      sku: 'fone-bt-x1',
      cep: '01310-100',
      atualizadoEm: '2026-12-07T03:00:00Z',
    });
    expect(fone).toEqual({
      sku: 'fone-bt-x1',
      nome: 'Fone Bluetooth X1',
      elegivelCupom: true,
      ofertas: [
        { loja: 'loja-a', precoCentavos: 20000, freteGratis: true, retiradaDisponivel: true },
        { loja: 'loja-b', precoCentavos: 20000, freteGratis: false, retiradaDisponivel: true },
        { loja: 'loja-c', precoCentavos: 21500, freteGratis: true, retiradaDisponivel: true },
      ],
      atualizadoEm: '2026-12-07T03:00:00Z',
    });
  });
});
