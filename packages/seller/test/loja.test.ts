import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import { lerConfig } from '../src/config.js';
import { FacilitatorFalso, requisitarComPagamento } from './helpers-x402.js';

function criarAppTeste() {
  return criarApp({
    config: lerConfig({ DATA_REFERENCIA: '2026-12-07' }),
    relogio: () => new Date('2026-12-07T03:00:00.000Z'),
    facilitador: new FacilitatorFalso(),
  });
}

describe('seller: POST /loja/cupons/aplicaveis', () => {
  it('aplica BEMVINDO10 para o carrinho do cenário C1 (subtotal com desconto 18000)', async () => {
    const app = criarAppTeste();
    const res = await requisitarComPagamento(app, '/loja/cupons/aplicaveis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loja: 'loja-b',
        itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
        perfil: { primeiraCompraEm: ['loja-b'] },
      }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      loja: 'loja-b',
      cupom: { codigo: 'BEMVINDO10', descontoCentavos: 2000 },
      subtotalCentavos: 20000,
      subtotalComDescontoCentavos: 18000,
      consultadoEm: '2026-12-07T03:00:00.000Z',
    });
  });

  it('revela PRIMEIRA15 na loja-c e retorna 400 antes do 402 para corpo inválido', async () => {
    const app = criarAppTeste();

    const resC = await requisitarComPagamento(app, '/loja/cupons/aplicaveis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loja: 'loja-c',
        itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
        perfil: { primeiraCompraEm: ['loja-c'] },
      }),
    });
    expect(resC.status).toBe(200);
    expect(((await resC.json()) as { cupom: { codigo: string } }).cupom.codigo).toBe('PRIMEIRA15');

    const invalido = await app.request('/loja/cupons/aplicaveis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loja: 'loja-b', itens: [], perfil: { primeiraCompraEm: [] } }),
    });
    expect(invalido.status).toBe(400);

    const jsonQuebrado = await app.request('/loja/cupons/aplicaveis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalido',
    });
    expect(jsonQuebrado.status).toBe(400);
  });
});
