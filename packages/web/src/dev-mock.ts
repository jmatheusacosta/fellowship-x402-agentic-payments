import type {
  ClienteApi,
  ConfigBackend,
  DetalhesTarefaWeb,
  OfertaSellerPublica,
  ResumoTarefaWeb,
} from './api.js';
import type { ServicoAuth } from './auth.js';
import type { ConfigRuntime } from './config.js';

const OFERTAS_MOCK: readonly OfertaSellerPublica[] = [
  {
    id: 'agregador-cupons',
    metodo: 'GET',
    caminho: '/agregador/cupons',
    preco: {
      usdc: '0.01',
      atomico: '10000',
      ativo: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      rede: 'eip155:84532',
    },
    cobertura: 'Cupons públicos das lojas Aurora, Boreal e Cometa. Não confirma elegibilidade.',
    atualizacao: 'Diária (00:00 BRT)',
    util: 'Comparar lojas quando o comprador ainda está escolhendo.',
  },
  {
    id: 'loja-cupons-aplicaveis',
    metodo: 'POST',
    caminho: '/loja/cupons/aplicaveis',
    preco: {
      usdc: '0.03',
      atomico: '30000',
      ativo: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      rede: 'eip155:84532',
    },
    cobertura: 'Melhor cupom aplicável em tempo real (inclui cupons privados da loja).',
    atualizacao: 'Tempo real',
    util: 'Confirmar o desconto exato para carrinho e perfil do cliente.',
  },
  {
    id: 'entregas-cotacoes',
    metodo: 'POST',
    caminho: '/entregas/cotacoes',
    preco: {
      usdc: '0.02',
      atomico: '20000',
      ativo: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      rede: 'eip155:84532',
    },
    cobertura: 'Valor de frete e prazo em dias úteis para CEPs de todo o Brasil (até 3 ofertas).',
    atualizacao: 'Tempo real',
    util: 'Avaliar o custo final completo das ofertas finalistas.',
  },
];

const TAREFAS_INICIAIS: DetalhesTarefaWeb[] = [
  {
    tarefaId: 'demo-c1',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B.',
    status: 'CONCLUIDA',
    tetoUsdc: '0.05',
    gastoUsdc: '0.05',
    tetoAtomico: '50000',
    disponivelAtomico: '0',
    reservadoAtomico: '0',
    gastoAtomico: '50000',
    criadoEm: '2026-12-14T15:00:00Z',
    atualizadoEm: '2026-12-14T15:00:08Z',
    resposta: [
      '## Resultado: Loja A é a mais barata (R$ 200,00)',
      '',
      '| Loja | Preço | Cupom | Frete | Total |',
      '|---|---:|---|---:|---:|',
      '| **Loja A** | R$ 200,00 | — | Grátis | **R$ 200,00** |',
      '| Loja B | R$ 200,00 | -R$ 20,00 (`BEMVINDO10`) | R$ 28,00 | R$ 208,00 |',
      '| Loja C | R$ 215,00 | — | Grátis | R$ 215,00 |',
      '',
      'Economia de **R$ 8,00** em relação à Loja B. Total gasto em USDC: `0.05 USDC`.',
    ].join('\n'),
    eventos: [
      { tipo: 'TAREFA_CRIADA', timestamp: '2026-12-14T15:00:00Z', detalhes: {} },
      { tipo: 'CATALOGO_CONSULTADO', timestamp: '2026-12-14T15:00:01Z', detalhes: {} },
      {
        tipo: 'DECISAO_AGENTE',
        timestamp: '2026-12-14T15:00:02Z',
        detalhes: { ferramenta: 'comprar_cupom_loja' },
      },
      {
        tipo: 'PAGAMENTO_CONFIRMADO',
        timestamp: '2026-12-14T15:00:03Z',
        detalhes: {
          valorAtomico: '30000',
          fornecedorId: 'loja-cupons',
          txHash: '0xfb89bfe80d2721d68d76be78a0efdfc0bf11d13e6f8b9f7931c4334021e15953',
        },
      },
      {
        tipo: 'PAGAMENTO_CONFIRMADO',
        timestamp: '2026-12-14T15:00:06Z',
        detalhes: {
          valorAtomico: '20000',
          fornecedorId: 'entregas-cotacoes',
          txHash: '0x2a14c5f981d3802a741c2f7b16a3f4a1994e91f10622d846c0aa9c49f8341201',
        },
      },
      {
        tipo: 'DECISAO_AGENTE',
        timestamp: '2026-12-14T15:00:07Z',
        detalhes: {
          ferramenta: 'calcular_preco_final',
          entrada: {
            loja: 'loja-a',
            subtotalCentavos: 20000,
            descontoCentavos: 0,
            freteCentavos: 0,
          },
        },
      },
      {
        tipo: 'DECISAO_AGENTE',
        timestamp: '2026-12-14T15:00:07Z',
        detalhes: {
          ferramenta: 'calcular_preco_final',
          entrada: {
            loja: 'loja-b',
            subtotalCentavos: 20000,
            descontoCentavos: 2000,
            freteCentavos: 2800,
          },
        },
      },
      { tipo: 'RESPOSTA_FINAL', timestamp: '2026-12-14T15:00:08Z', detalhes: {} },
    ],
  },
  {
    tarefaId: 'demo-c2',
    pedido: 'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? (teto 0.03)',
    status: 'CONCLUIDA',
    tetoUsdc: '0.03',
    gastoUsdc: '0.03',
    tetoAtomico: '30000',
    disponivelAtomico: '0',
    reservadoAtomico: '0',
    gastoAtomico: '30000',
    criadoEm: '2026-12-14T14:50:00Z',
    atualizadoEm: '2026-12-14T14:50:05Z',
    resposta:
      'Cupom `BEMVINDO10` confirmado na Loja B (-R$ 20,00), mas a cotação de frete (`0.02 USDC`) foi bloqueada pelo teto restante de `0.00 USDC`.',
    eventos: [
      { tipo: 'TAREFA_CRIADA', timestamp: '2026-12-14T14:50:00Z', detalhes: {} },
      {
        tipo: 'PAGAMENTO_CONFIRMADO',
        timestamp: '2026-12-14T14:50:02Z',
        detalhes: {
          valorAtomico: '30000',
          fornecedorId: 'loja-cupons',
          txHash: '0xfb89bfe80d2721d68d76be78a0efdfc0bf11d13e6f8b9f7931c4334021e15953',
        },
      },
      {
        tipo: 'PAGAMENTO_BLOQUEADO',
        timestamp: '2026-12-14T14:50:04Z',
        detalhes: { motivo: 'TETO_INSUFICIENTE', valorAtomico: '20000' },
      },
      { tipo: 'RESPOSTA_FINAL', timestamp: '2026-12-14T14:50:05Z', detalhes: {} },
    ],
  },
  {
    tarefaId: 'demo-c3',
    pedido: 'Onde o mouse-m3 sai mais barato com entrega para o CEP 01310-100?',
    status: 'CONCLUIDA',
    tetoUsdc: '0.05',
    gastoUsdc: '0',
    tetoAtomico: '50000',
    disponivelAtomico: '50000',
    reservadoAtomico: '0',
    gastoAtomico: '0',
    criadoEm: '2026-12-14T14:40:00Z',
    atualizadoEm: '2026-12-14T14:40:02Z',
    resposta:
      'Para o `mouse-m3` (oferta relâmpago sem cupom), o catálogo gratuito já mostra que a **Loja Cometa** tem o menor preço (**R$ 89,00**) com frete grátis para SP. Gasto em USDC: `0 USDC`.',
    eventos: [
      { tipo: 'TAREFA_CRIADA', timestamp: '2026-12-14T14:40:00Z', detalhes: {} },
      { tipo: 'CATALOGO_CONSULTADO', timestamp: '2026-12-14T14:40:01Z', detalhes: {} },
      { tipo: 'RESPOSTA_FINAL', timestamp: '2026-12-14T14:40:02Z', detalhes: {} },
    ],
  },
];

export function criarAmbienteMockDev(): {
  configRuntime: ConfigRuntime;
  auth: ServicoAuth;
  api: ClienteApi;
  config: ConfigBackend;
} {
  let logado = true;
  const tarefas = new Map<string, DetalhesTarefaWeb>(TAREFAS_INICIAIS.map((t) => [t.tarefaId, t]));
  const consultasPorId = new Map<string, number>();

  const config: ConfigBackend = {
    tetoPadraoUsdc: '0.05',
    tetoMaximoUsdc: '0.20',
    rede: 'eip155:84532',
    sellerUrl: 'https://seller.mock.local',
  };

  const auth: ServicoAuth = {
    entrar: () => {
      logado = true;
      return Promise.resolve({ status: 'AUTENTICADO' });
    },
    confirmarNovaSenha: () => {
      logado = true;
      return Promise.resolve({ status: 'AUTENTICADO' });
    },
    obterAccessToken: () => Promise.resolve(logado ? 'mock-jwt-dev' : undefined),
    sair: () => {
      logado = false;
      return Promise.resolve();
    },
  };

  const api: ClienteApi = {
    obterConfig: () => Promise.resolve(config),
    criarTarefa: (pedido, tetoUsdc = config.tetoPadraoUsdc) => {
      const id = `demo-${String(tarefas.size + 1)}`;
      const agora = new Date().toISOString();
      const emExecucao: DetalhesTarefaWeb = {
        tarefaId: id,
        pedido,
        status: 'EXECUTANDO',
        tetoUsdc,
        gastoUsdc: '0.03',
        tetoAtomico: '50000',
        gastoAtomico: '30000',
        reservadoAtomico: '20000',
        disponivelAtomico: '0',
        criadoEm: agora,
        atualizadoEm: agora,
        eventos: [
          { tipo: 'TAREFA_CRIADA', timestamp: agora, detalhes: {} },
          { tipo: 'CATALOGO_CONSULTADO', timestamp: agora, detalhes: {} },
          {
            tipo: 'PAGAMENTO_AUTORIZADO',
            timestamp: agora,
            detalhes: { fornecedorId: 'entregas-cotacoes', valorAtomico: '20000' },
          },
        ],
      };
      tarefas.set(id, emExecucao);
      consultasPorId.set(id, 0);
      return Promise.resolve({ tarefaId: id, status: 'EXECUTANDO', tetoUsdc });
    },
    listarTarefas: (): Promise<ResumoTarefaWeb[]> => Promise.resolve([...tarefas.values()]),
    buscarTarefa: (tarefaId) => {
      const t = tarefas.get(tarefaId);
      if (!t) {
        return Promise.reject(new Error(`Tarefa ${tarefaId} não encontrada`));
      }
      const n = (consultasPorId.get(tarefaId) ?? 1) + 1;
      consultasPorId.set(tarefaId, n);
      if (t.status === 'EXECUTANDO' && n >= 2) {
        const base = TAREFAS_INICIAIS[0];
        if (!base) {
          return Promise.resolve(t);
        }
        const concluida: DetalhesTarefaWeb = {
          ...base,
          tarefaId: t.tarefaId,
          pedido: t.pedido,
          tetoUsdc: t.tetoUsdc,
          status: 'CONCLUIDA',
        };
        tarefas.set(tarefaId, concluida);
        return Promise.resolve(concluida);
      }
      return Promise.resolve(t);
    },
    listarOfertasSeller: () => Promise.resolve([...OFERTAS_MOCK]),
  };

  const configRuntime: ConfigRuntime = {
    regiao: 'us-east-1',
    userPoolId: 'mock-pool',
    userPoolClientId: 'mock-client',
    buyerApiUrl: 'https://buyer.mock.local',
    sellerUrl: 'https://seller.mock.local',
  };

  return { configRuntime, auth, api, config };
}
