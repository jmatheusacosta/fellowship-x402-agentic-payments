import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import { lerConfig } from '../src/config.js';
import { FacilitatorFalso, requisitarComPagamento } from './helpers-x402.js';

function criarAppTeste() {
  return criarApp({
    config: lerConfig({}),
    facilitador: new FacilitatorFalso(),
  });
}

describe('seller: POST /entregas/cotacoes', () => {
  it('retorna frete e prazo para SP (cenário C1)', async () => {
    const app = criarAppTeste();
    const res = await requisitarComPagamento(app, '/entregas/cotacoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cep: '01310-100',
        ofertas: [
          { loja: 'loja-a', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
          { loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
        ],
      }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      cep: '01310100',
      regiao: 'SP',
      cotacoes: [
        { loja: 'loja-a', freteCentavos: 0, prazoDiasUteis: 2 },
        { loja: 'loja-b', freteCentavos: 2800, prazoDiasUteis: 3 },
      ],
    });
  });

  it('retorna frete menor para Curitiba (cenário C1b) e rejeita mais de 3 ofertas com 400 antes do 402', async () => {
    const app = criarAppTeste();

    const sul = await requisitarComPagamento(app, '/entregas/cotacoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cep: '80010-000',
        ofertas: [{ loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] }],
      }),
    });
    expect(sul.status).toBe(200);
    expect(await sul.json()).toEqual({
      cep: '80010000',
      regiao: 'Sul',
      cotacoes: [{ loja: 'loja-b', freteCentavos: 1500, prazoDiasUteis: 2 }],
    });

    const oferta = { loja: 'loja-a', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] };
    const excesso = await app.request('/entregas/cotacoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cep: '01310100',
        ofertas: [oferta, oferta, oferta, oferta],
      }),
    });
    expect(excesso.status).toBe(400);
  });
});
