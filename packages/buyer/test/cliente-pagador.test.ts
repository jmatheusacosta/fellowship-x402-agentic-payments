import { encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http';
import type { PaymentRequired, SettleResponse } from '@x402/core/types';
import { describe, expect, it, vi } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA } from '@app/shared';
import { criarFornecedoresConfiaveis } from '../src/fornecedores.js';
import { RegistroEventosMemoria } from '../src/orcamento/eventos.js';
import { LedgerOrcamentoMemoria } from '../src/orcamento/ledger-memoria.js';
import { criarFetchPagador, ErroPagamentoBloqueado } from '../src/x402/cliente-pagador.js';

const SELLER_URL = 'https://seller.exemplo.test';
const PAY_TO = '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F' as const;
const FORNECEDORES = criarFornecedoresConfiaveis(SELLER_URL, PAY_TO);

function criarContaEspia() {
  const conta = privateKeyToAccount(generatePrivateKey());
  const signTypedDataSpy = vi.spyOn(conta, 'signTypedData');
  return { conta, signTypedDataSpy };
}

function montar402(
  url: string,
  valorAtomico: string,
  extras?: Partial<{
    network: string;
    asset: string;
    payTo: string;
    scheme: string;
  }>,
): Response {
  const payload: PaymentRequired = {
    x402Version: 2,
    error: 'Payment required',
    resource: {
      url,
      description: 'Rota de teste',
      mimeType: 'application/json',
    },
    accepts: [
      {
        scheme: extras?.scheme ?? 'exact',
        network: (extras?.network ?? REDE_BASE_SEPOLIA) as `${string}:${string}`,
        amount: valorAtomico,
        asset: extras?.asset ?? USDC_BASE_SEPOLIA,
        payTo: extras?.payTo ?? PAY_TO,
        maxTimeoutSeconds: 300,
        extra: { name: 'USDC', version: '2' },
      },
    ],
  };

  return new Response(JSON.stringify(payload), {
    status: 402,
    headers: {
      'content-type': 'application/json',
      'payment-required': encodePaymentRequiredHeader(payload),
    },
  });
}

function montar200(dados: unknown, txHash = '0xtx123'): Response {
  const settle: SettleResponse = {
    success: true,
    transaction: txHash,
    network: REDE_BASE_SEPOLIA,
    payer: '0x246C1B6F021fa1699078e2d203584188Ca795eA6',
  };
  return new Response(JSON.stringify(dados), {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'payment-response': encodePaymentResponseHeader(settle),
    },
  });
}

describe('criarFetchPagador', () => {
  it('aprova duas compras (0.03 + 0.02) dentro do teto de 0.05 USDC', async () => {
    const { conta, signTypedDataSpy } = criarContaEspia();
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t1', 50_000n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      const temAssinatura = req.headers.has('payment-signature');
      if (req.url.includes('/loja/cupons/aplicaveis')) {
        return Promise.resolve(
          temAssinatura ? montar200({ ok: 'loja' }, '0xtx1') : montar402(req.url, '30000'),
        );
      }
      return Promise.resolve(
        temAssinatura ? montar200({ ok: 'frete' }, '0xtx2') : montar402(req.url, '20000'),
      );
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't1',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    const r1 = await fetchPago(`${SELLER_URL}/loja/cupons/aplicaveis`, { method: 'POST' });
    const r2 = await fetchPago(`${SELLER_URL}/entregas/cotacoes`, { method: 'POST' });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(signTypedDataSpy).toHaveBeenCalledTimes(2);
    expect(await ledger.saldo('t1')).toEqual({
      tetoAtomico: 50_000n,
      disponivelAtomico: 0n,
      reservadoAtomico: 0n,
      gastoAtomico: 50_000n,
    });
  });

  it('bloqueia segunda compra sem chamar o signer quando teto é insuficiente', async () => {
    const { conta, signTypedDataSpy } = criarContaEspia();
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t2', 30_000n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      const temAssinatura = req.headers.has('payment-signature');
      if (req.url.includes('/loja/cupons/aplicaveis')) {
        return Promise.resolve(
          temAssinatura ? montar200({ ok: 'loja' }) : montar402(req.url, '30000'),
        );
      }
      return Promise.resolve(montar402(req.url, '20000'));
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't2',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    const r1 = await fetchPago(`${SELLER_URL}/loja/cupons/aplicaveis`, { method: 'POST' });
    expect(r1.status).toBe(200);
    expect(signTypedDataSpy).toHaveBeenCalledTimes(1);

    await expect(
      fetchPago(`${SELLER_URL}/entregas/cotacoes`, { method: 'POST' }),
    ).rejects.toMatchObject({
      name: 'ErroPagamentoBloqueado',
      motivo: 'TETO_INSUFICIENTE',
    });

    expect(signTypedDataSpy).toHaveBeenCalledTimes(1);
    const evs = await eventos.listar('t2');
    expect(evs.some((e) => e.tipo === 'PAGAMENTO_BLOQUEADO')).toBe(true);
  });

  it('bloqueia compras com teto zero sem chamar o signer', async () => {
    const { conta, signTypedDataSpy } = criarContaEspia();
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t3', 0n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      return Promise.resolve(montar402(req.url, '10000'));
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't3',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    await expect(fetchPago(`${SELLER_URL}/agregador/cupons?sku=fone-bt-x1`)).rejects.toBeInstanceOf(
      ErroPagamentoBloqueado,
    );
    expect(signTypedDataSpy).not.toHaveBeenCalled();
  });

  it('bloqueia destinatário inesperado sem chamar o signer', async () => {
    const { conta, signTypedDataSpy } = criarContaEspia();
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t4', 50_000n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      return Promise.resolve(
        montar402(req.url, '10000', {
          payTo: '0x000000000000000000000000000000000000dEaD',
        }),
      );
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't4',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    await expect(fetchPago(`${SELLER_URL}/agregador/cupons?sku=fone-bt-x1`)).rejects.toMatchObject({
      motivo: 'DESTINATARIO_INVALIDO',
    });
    expect(signTypedDataSpy).not.toHaveBeenCalled();
    expect(await ledger.saldo('t4')).toEqual({
      tetoAtomico: 50_000n,
      disponivelAtomico: 50_000n,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
    });
  });

  it('libera reserva quando a liquidação falha no servidor', async () => {
    const { conta } = criarContaEspia();
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t5', 50_000n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      if (!req.headers.has('payment-signature')) {
        return Promise.resolve(montar402(req.url, '20000'));
      }
      const settleFalha: SettleResponse = {
        success: false,
        errorReason: 'stale_pending_nonce',
        transaction: '',
        network: REDE_BASE_SEPOLIA,
        payer: '0x246C1B6F021fa1699078e2d203584188Ca795eA6',
      };
      return Promise.resolve(
        new Response(JSON.stringify({ error: 'failed' }), {
          status: 402,
          headers: {
            'content-type': 'application/json',
            'payment-response': encodePaymentResponseHeader(settleFalha),
          },
        }),
      );
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't5',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    const resp = await fetchPago(`${SELLER_URL}/entregas/cotacoes`, { method: 'POST' });
    expect(resp.status).toBe(402);
    expect(await ledger.saldo('t5')).toEqual({
      tetoAtomico: 50_000n,
      disponivelAtomico: 50_000n,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
    });
    const evs = await eventos.listar('t5');
    expect(evs.some((e) => e.tipo === 'PAGAMENTO_FALHOU')).toBe(true);
  });

  it('mantém invariante sob chamadas concorrentes (Promise.all)', async () => {
    const { conta } = criarContaEspia();
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t6', 40_000n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      return Promise.resolve(
        req.headers.has('payment-signature')
          ? montar200({ ok: true })
          : montar402(req.url, '30000'),
      );
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't6',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    const resultados = await Promise.allSettled([
      fetchPago(`${SELLER_URL}/loja/cupons/aplicaveis`, { method: 'POST' }),
      fetchPago(`${SELLER_URL}/loja/cupons/aplicaveis`, { method: 'POST' }),
    ]);

    const aprovadas = resultados.filter((r) => r.status === 'fulfilled');
    const bloqueadas = resultados.filter((r) => r.status === 'rejected');
    expect(aprovadas).toHaveLength(1);
    expect(bloqueadas).toHaveLength(1);

    const saldo = await ledger.saldo('t6');
    expect(saldo.gastoAtomico).toBe(30_000n);
    expect(saldo.disponivelAtomico).toBe(10_000n);
    expect(saldo.reservadoAtomico).toBe(0n);
    expect(saldo.disponivelAtomico + saldo.reservadoAtomico + saldo.gastoAtomico).toBe(
      saldo.tetoAtomico,
    );
  });

  it('libera reserva se a assinatura falhar em onPaymentCreationFailure e propaga erro de rede', async () => {
    const { conta, signTypedDataSpy } = criarContaEspia();
    signTypedDataSpy.mockRejectedValueOnce(new Error('KMS indisponível'));
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t7', 50_000n);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const req = input instanceof Request ? input : new Request(input);
      return Promise.resolve(montar402(req.url, '20000'));
    });

    const fetchPago = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't7',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchMock,
    });

    await expect(fetchPago(`${SELLER_URL}/entregas/cotacoes`, { method: 'POST' })).rejects.toThrow(
      'Failed to create payment payload',
    );

    expect(await ledger.saldo('t7')).toEqual({
      tetoAtomico: 50_000n,
      disponivelAtomico: 50_000n,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
    });

    const fetchRedeErro = vi.fn<typeof fetch>(() => Promise.reject(new Error('Falha de rede')));
    const fetchPagoRede = criarFetchPagador({
      conta,
      ledger,
      eventos,
      tarefaId: 't7',
      fornecedores: FORNECEDORES,
      fetchImpl: fetchRedeErro,
    });
    await expect(
      fetchPagoRede(`${SELLER_URL}/entregas/cotacoes`, { method: 'POST' }),
    ).rejects.toThrow('Falha de rede');
  });
});
