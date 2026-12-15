import { REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import { lerConfig } from '../src/config.js';
import {
  FacilitatorFalso,
  TX_HASH_TESTE,
  criarCabecalhoPaymentSignature,
  decodificarPaymentRequired,
  decodificarPaymentResponse,
} from './helpers-x402.js';

const PAY_TO = '0x0000000000000000000000000000000000000042';

function criarAppTeste(facilitador = new FacilitatorFalso()) {
  const app = criarApp({
    config: lerConfig({ SELLER_PAY_TO: PAY_TO, DATA_REFERENCIA: '2026-12-07' }),
    relogio: () => new Date('2026-12-07T03:00:00.000Z'),
    facilitador,
  });
  return { app, facilitador };
}

describe('seller: proteção x402 v2', () => {
  it.each([
    {
      nome: 'GET /agregador/cupons',
      url: '/agregador/cupons?sku=fone-bt-x1',
      init: undefined,
      amountEsperado: '10000',
    },
    {
      nome: 'POST /loja/cupons/aplicaveis',
      url: '/loja/cupons/aplicaveis',
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loja: 'loja-b',
          itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
          perfil: { primeiraCompraEm: ['loja-b'] },
        }),
      },
      amountEsperado: '30000',
    },
    {
      nome: 'POST /entregas/cotacoes',
      url: '/entregas/cotacoes',
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cep: '01310-100',
          ofertas: [{ loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] }],
        }),
      },
      amountEsperado: '20000',
    },
  ])(
    '$nome sem pagamento retorna 402 com PAYMENT-REQUIRED v2 ($amountEsperado)',
    async ({ url, init, amountEsperado }) => {
      const { app } = criarAppTeste();
      const res = await app.request(url, init);
      expect(res.status).toBe(402);

      const req = decodificarPaymentRequired(res.headers.get('PAYMENT-REQUIRED'));
      expect(req.x402Version).toBe(2);
      expect(req.accepts[0]).toMatchObject({
        scheme: 'exact',
        network: REDE_BASE_SEPOLIA,
        asset: USDC_BASE_SEPOLIA,
        payTo: PAY_TO,
        amount: amountEsperado,
      });
    },
  );

  it('mantém rotas gratuitas acessíveis (200) sem pagamento', async () => {
    const { app } = criarAppTeste();
    expect((await app.request('/saude')).status).toBe(200);
    expect((await app.request('/ofertas')).status).toBe(200);
    expect((await app.request('/catalogo')).status).toBe(200);
  });

  it('entrega dados e devolve PAYMENT-RESPONSE quando o facilitador aprova', async () => {
    const { app, facilitador } = criarAppTeste();
    const primeira = await app.request('/agregador/cupons?sku=fone-bt-x1');
    expect(primeira.status).toBe(402);

    const paymentRequired = decodificarPaymentRequired(primeira.headers.get('PAYMENT-REQUIRED'));
    const segunda = await app.request('/agregador/cupons?sku=fone-bt-x1', {
      headers: { 'PAYMENT-SIGNATURE': criarCabecalhoPaymentSignature(paymentRequired) },
    });

    expect(segunda.status).toBe(200);
    expect(facilitador.verifyChamadas).toBe(1);
    expect(facilitador.settleChamadas).toBe(1);

    const settlement = decodificarPaymentResponse(segunda.headers.get('PAYMENT-RESPONSE'));
    expect(settlement.success).toBe(true);
    expect(settlement.transaction).toBe(TX_HASH_TESTE);
  });

  it('bloqueia entrega quando o facilitador recusa a verificação', async () => {
    const facilitador = new FacilitatorFalso();
    facilitador.deveAprovar = false;
    const { app } = criarAppTeste(facilitador);

    const primeira = await app.request('/agregador/cupons');
    const paymentRequired = decodificarPaymentRequired(primeira.headers.get('PAYMENT-REQUIRED'));
    const segunda = await app.request('/agregador/cupons', {
      headers: { 'PAYMENT-SIGNATURE': criarCabecalhoPaymentSignature(paymentRequired) },
    });

    expect(segunda.status).toBe(402);
    expect(facilitador.verifyChamadas).toBe(1);
    expect(facilitador.settleChamadas).toBe(0);
  });
});
