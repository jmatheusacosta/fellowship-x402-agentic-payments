import { describe, expect, it, vi } from 'vitest';
import { RegistroEventosMemoria } from '../src/orcamento/eventos.js';
import { LedgerOrcamentoMemoria } from '../src/orcamento/ledger-memoria.js';
import { ErroPagamentoBloqueado } from '../src/x402/cliente-pagador.js';
import { criarExecutorFerramentas, DEFINICOES_FERRAMENTAS } from '../src/agente/ferramentas.js';

describe('ferramentas do agente', () => {
  it('não expõe parâmetros editáveis de teto ou orçamento nas definições', () => {
    for (const def of DEFINICOES_FERRAMENTAS) {
      const props = (def.schemaEntrada.properties ?? {}) as Record<string, unknown>;
      expect(props).not.toHaveProperty('teto');
      expect(props).not.toHaveProperty('orcamento');
      expect(props).not.toHaveProperty('limite');
    }
  });

  it('executa consultar_catalogo e listar_ofertas_pagas gratuitamente', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t1', 50_000n);

    const fetchGratuito = vi.fn<typeof fetch>((input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/catalogo')) {
        return Promise.resolve(
          new Response(JSON.stringify({ ofertas: [{ loja: 'loja-a', precoCentavos: 20000 }] }), {
            status: 200,
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ ofertas: [{ id: 'loja-cupons', precoUSDC: '0.030000' }] }), {
          status: 200,
        }),
      );
    });

    const executor = criarExecutorFerramentas({
      sellerBaseUrl: 'https://seller.test/',
      fetchGratuito,
      fetchPago: vi.fn<typeof fetch>(),
      ledger,
      eventos,
      tarefaId: 't1',
    });

    const cat = await executor('consultar_catalogo', { sku: 'fone-bt-x1', cep: '01310-100' });
    expect(cat.erro).toBe(false);
    expect(cat.conteudo).toEqual({ ofertas: [{ loja: 'loja-a', precoCentavos: 20000 }] });

    const ofs = await executor('listar_ofertas_pagas', {});
    expect(ofs.erro).toBe(false);
    expect(ofs.conteudo).toMatchObject({
      orcamentoSomenteLeitura: {
        disponivelUSDC: '0.05',
        gastoUSDC: '0',
        tetoUSDC: '0.05',
      },
    });

    const evs = await eventos.listar('t1');
    expect(evs.some((e) => e.tipo === 'CATALOGO_CONSULTADO')).toBe(true);
  });

  it('executa ferramentas pagas e adiciona aviso de elegibilidade no agregador', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t2', 50_000n);

    const fetchPago = vi.fn<typeof fetch>((input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/agregador/cupons')) {
        return Promise.resolve(
          new Response(JSON.stringify({ cupons: ['PROMO10'] }), { status: 200 }),
        );
      }
      if (url.includes('/loja/cupons/aplicaveis')) {
        return Promise.resolve(
          new Response(JSON.stringify({ descontoCentavos: 2000 }), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ cotacoes: [{ freteCentavos: 2800 }] }), { status: 200 }),
      );
    });

    const executor = criarExecutorFerramentas({
      sellerBaseUrl: 'https://seller.test',
      fetchGratuito: vi.fn<typeof fetch>(),
      fetchPago,
      ledger,
      eventos,
      tarefaId: 't2',
    });

    const agg = await executor('comprar_cupons_agregador', { sku: 'fone-bt-x1', loja: 'loja-b' });
    const aggConteudo = agg.conteudo as { cupons?: string[]; aviso?: string };
    expect(aggConteudo.cupons).toEqual(['PROMO10']);
    expect(aggConteudo.aviso).toContain('Elegibilidade não confirmada');

    const loja = await executor('comprar_cupom_loja', {
      loja: 'loja-b',
      itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
      perfil: { primeiraCompraEm: ['loja-b'] },
    });
    expect(loja.conteudo).toEqual({ descontoCentavos: 2000 });

    const frete = await executor('comprar_cotacao_frete', {
      cep: '01310-100',
      ofertas: [{ loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] }],
    });
    expect(frete.conteudo).toEqual({ cotacoes: [{ freteCentavos: 2800 }] });
  });

  it('retorna { erro: true, status } quando resposta HTTP paga não é ok', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t2b', 50_000n);

    const fetchPago = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ erro: 'bad_request' }), { status: 400 })),
    );

    const executor = criarExecutorFerramentas({
      sellerBaseUrl: 'https://seller.test',
      fetchPago,
      ledger,
      eventos,
      tarefaId: 't2b',
    });

    const res = await executor('comprar_cupons_agregador', {});
    expect(res.conteudo).toEqual({
      erro: true,
      status: 400,
      detalhes: { erro: 'bad_request' },
    });
  });

  it('retorna { bloqueado: true, motivo } quando fetchPago lança ErroPagamentoBloqueado', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t3', 0n);

    const fetchPago = vi.fn<typeof fetch>(() =>
      Promise.reject(new ErroPagamentoBloqueado('COMPRAS_DESATIVADAS', 'Teto zero')),
    );

    const executor = criarExecutorFerramentas({
      sellerBaseUrl: 'https://seller.test',
      fetchPago,
      ledger,
      eventos,
      tarefaId: 't3',
    });

    const res = await executor('comprar_cotacao_frete', {
      cep: '01310-100',
      ofertas: [{ loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] }],
    });
    expect(res.erro).toBe(false);
    expect(res.conteudo).toEqual({
      bloqueado: true,
      motivo: 'COMPRAS_DESATIVADAS',
      mensagem: 'Teto zero',
    });
  });

  it('calcula preço final deterministicamente e trata erros de entrada ou ferramenta desconhecida', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();
    await ledger.iniciar('t4', 10_000n);

    const executor = criarExecutorFerramentas({
      sellerBaseUrl: 'https://seller.test',
      fetchPago: vi.fn<typeof fetch>(),
      ledger,
      eventos,
      tarefaId: 't4',
    });

    const calc = await executor('calcular_preco_final', {
      precoCentavos: 20000,
      descontoCentavos: 2000,
      freteCentavos: 1500,
    });
    expect(calc.erro).toBe(false);
    expect(calc.conteudo).toEqual({
      precoCentavos: 20000,
      descontoCentavos: 2000,
      freteCentavos: 1500,
      totalCentavos: 19500,
      totalFormatado: 'R$ 195,00',
    });

    const desc = await executor('ferramenta_inexistente', {});
    expect(desc.erro).toBe(true);

    const invalido = await executor('calcular_preco_final', { precoCentavos: -10 });
    expect(invalido.erro).toBe(true);
  });
});
