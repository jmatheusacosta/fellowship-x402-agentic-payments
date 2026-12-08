import { describe, expect, it } from 'vitest';
import { CUPONS } from '../src/dados/cupons.js';
import { TABELA_FRETES } from '../src/dados/fretes.js';
import { LOJAS, LOJAS_POR_ID } from '../src/dados/lojas.js';
import { PRODUTOS, PRODUTOS_POR_SKU } from '../src/dados/produtos.js';

describe('dados fictícios', () => {
  it('contém as 3 lojas do contrato', () => {
    expect(LOJAS).toHaveLength(3);
    expect(LOJAS_POR_ID['loja-b'].nome).toBe('Loja Boreal');
    expect(LOJAS.every((l) => l.retiradaDisponivel)).toBe(true);
  });

  it('contém os 5 produtos com preços de etiqueta e elegibilidade a cupom', () => {
    expect(PRODUTOS).toHaveLength(5);
    expect(PRODUTOS_POR_SKU['fone-bt-x1'].precosCentavos).toEqual({
      'loja-a': 20000,
      'loja-b': 20000,
      'loja-c': 21500,
    });
    expect(PRODUTOS_POR_SKU['mouse-m3'].elegivelCupom).toBe(false);
  });

  it('contém os cupons públicos e o cupom privado PRIMEIRA15', () => {
    expect(CUPONS).toHaveLength(4);
    const privado = CUPONS.find((c) => c.codigo === 'PRIMEIRA15');
    expect(privado?.publico).toBe(false);
    expect(privado?.descontoMaximoCentavos).toBe(4000);
  });

  it('contém a tabela de frete por loja e região', () => {
    expect(TABELA_FRETES['loja-b'].SP).toEqual({ freteCentavos: 2800, prazoDiasUteis: 3 });
    expect(TABELA_FRETES['loja-b'].Sul).toEqual({ freteCentavos: 1500, prazoDiasUteis: 2 });
    expect(TABELA_FRETES['loja-c'].SP.freteCentavos).toBe(0);
  });
});
