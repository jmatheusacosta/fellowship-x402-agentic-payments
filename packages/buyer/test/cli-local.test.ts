import { describe, expect, it, vi } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ModeloRoteirizado } from '../src/agente/modelo.js';
import { executarTarefa } from '../src/agente/orquestrador.js';
import { criarSellerSimuladoFetch, executarCliLocal, parsearArgsCli } from '../src/cli/local.js';
import { RegistroEventosMemoria } from '../src/orcamento/eventos.js';
import { LedgerOrcamentoMemoria } from '../src/orcamento/ledger-memoria.js';

describe('cli/local', () => {
  it('faz parsing de flags --teto, --simular e pedido', () => {
    const args = parsearArgsCli([
      '--teto',
      '0.03',
      '--simular',
      '--seller-url',
      'https://s.test',
      '--pay-to',
      '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F',
      '--model',
      'modelo-x',
      'Onde',
      'comprar',
      'fone-bt-x1?',
    ]);
    expect(args.tetoUsdc).toBe('0.03');
    expect(args.simular).toBe(true);
    expect(args.sellerUrl).toBe('https://s.test');
    expect(args.modelId).toBe('modelo-x');
    expect(args.pedido).toBe('Onde comprar fone-bt-x1?');
  });

  it('rejeita chamada sem pedido', () => {
    expect(() => parsearArgsCli(['--teto', '0.05'])).toThrow('Uso:');
  });

  it('simula seller x402 em processo com conta efêmera sem gastar USDC real', async () => {
    const conta = privateKeyToAccount(generatePrivateKey());
    const payTo = '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F' as const;
    const fetchSimulado = criarSellerSimuladoFetch(payTo, conta.address);
    const ledger = new LedgerOrcamentoMemoria();
    const eventos = new RegistroEventosMemoria();

    const resp404 = await fetchSimulado('http://seller.simulado.local/desconhecida');
    expect(resp404.status).toBe(404);

    const modelo = new ModeloRoteirizado([
      {
        tipo: 'tool_use',
        chamadas: [
          { id: '0', nome: 'listar_ofertas_pagas', entrada: {} },
          { id: '1', nome: 'consultar_catalogo', entrada: { sku: 'fone-bt-x1', cep: '01310-100' } },
          { id: '2', nome: 'comprar_cupons_agregador', entrada: { sku: 'fone-bt-x1' } },
          {
            id: '3',
            nome: 'comprar_cupom_loja',
            entrada: {
              loja: 'loja-b',
              itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
              perfil: { primeiraCompraEm: ['loja-b'] },
            },
          },
          {
            id: '4',
            nome: 'comprar_cotacao_frete',
            entrada: {
              cep: '01310-100',
              ofertas: [{ loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] }],
            },
          },
        ],
        motivoParada: 'tool_use',
      },
      {
        tipo: 'texto',
        texto: 'Simulação concluída.',
        motivoParada: 'end_turn',
      },
    ]);

    const res = await executarTarefa({
      tarefaId: 'sim-1',
      pedido: 'Teste simulado',
      tetoAtomico: 60_000n,
      deps: {
        modelo,
        conta,
        sellerBaseUrl: 'http://seller.simulado.local',
        payToEsperado: payTo,
        ledger,
        eventos,
        fetchImpl: fetchSimulado,
      },
    });

    expect(res.totalGastoUsdc).toBe('0.06');
    expect(res.ferramentasChamadas[2]?.conteudo).toMatchObject({
      aviso: 'Elegibilidade não confirmada para este carrinho e perfil.',
    });
  });

  it('executa executarCliLocal em modo --simular exibindo aviso explícito', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const modelo = new ModeloRoteirizado([
        { tipo: 'texto', texto: 'Resposta simulada CLI.', motivoParada: 'end_turn' },
      ]);
      await executarCliLocal(['--teto', '0.03', '--simular', 'Onde comprar fone-bt-x1?'], modelo);
      const saidas = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(saidas).toContain('MODO SIMULADO');
      expect(saidas).toContain('Resposta simulada CLI.');
    } finally {
      logSpy.mockRestore();
    }
  });
});
