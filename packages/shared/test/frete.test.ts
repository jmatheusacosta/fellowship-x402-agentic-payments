import { describe, expect, it } from 'vitest';
import { cotarFrete } from '../src/regras/frete.js';

describe('cotação de frete', () => {
  it('retorna cotações por região para as ofertas solicitadas', () => {
    const res = cotarFrete('01310-100', [
      { loja: 'loja-a', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
      { loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
    ]);

    expect(res).toEqual({
      cep: '01310100',
      regiao: 'SP',
      cotacoes: [
        { loja: 'loja-a', freteCentavos: 0, prazoDiasUteis: 2 },
        { loja: 'loja-b', freteCentavos: 2800, prazoDiasUteis: 3 },
      ],
    });
  });

  it('retorna frete menor para loja-b no Sul', () => {
    const res = cotarFrete('80010-000', [
      { loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
    ]);
    expect(res.regiao).toBe('Sul');
    expect(res.cotacoes[0]).toEqual({ loja: 'loja-b', freteCentavos: 1500, prazoDiasUteis: 2 });
  });
});
