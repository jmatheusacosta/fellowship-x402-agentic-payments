export class ErroNaoAutorizado extends Error {
  constructor(mensagem = 'Sessão expirada ou não autorizada') {
    super(mensagem);
    this.name = 'ErroNaoAutorizado';
  }
}

export class ErroApi extends Error {
  readonly status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.name = 'ErroApi';
    this.status = status;
  }
}

export interface ConfigBackend {
  readonly tetoPadraoUsdc: string;
  readonly tetoMaximoUsdc: string;
  readonly rede: string;
  readonly sellerUrl: string;
}

export interface EventoTarefaWeb {
  readonly tipo: string;
  readonly timestamp: string;
  readonly detalhes: Record<string, unknown>;
}

export interface ResumoTarefaWeb {
  readonly tarefaId: string;
  readonly pedido: string;
  readonly status: 'PENDENTE' | 'EXECUTANDO' | 'CONCLUIDA' | 'FALHOU';
  readonly tetoUsdc: string;
  readonly gastoUsdc: string;
  readonly tetoAtomico: string;
  readonly disponivelAtomico: string;
  readonly reservadoAtomico: string;
  readonly gastoAtomico: string;
  readonly resposta?: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
}

export interface DetalhesTarefaWeb extends ResumoTarefaWeb {
  readonly eventos: readonly EventoTarefaWeb[];
}

export interface OfertaSellerPublica {
  readonly id: string;
  readonly metodo: string;
  readonly caminho: string;
  readonly preco?: {
    readonly usdc: string;
    readonly atomico: string;
    readonly ativo: string;
    readonly rede: string;
  };
  readonly precoUSDC?: string;
  readonly cobertura: string;
  readonly atualizacao: string;
  readonly util?: string;
  readonly payTo?: string;
}

export interface ClienteApi {
  obterConfig(): Promise<ConfigBackend>;
  criarTarefa(
    pedido: string,
    tetoUsdc?: string,
  ): Promise<{ tarefaId: string; status: string; tetoUsdc: string }>;
  listarTarefas(): Promise<ResumoTarefaWeb[]>;
  buscarTarefa(tarefaId: string): Promise<DetalhesTarefaWeb>;
  listarOfertasSeller(): Promise<OfertaSellerPublica[]>;
}

export interface OpcoesClienteApi {
  readonly buyerApiUrl: string;
  readonly sellerUrl: string;
  readonly obterToken: () => Promise<string | undefined>;
  readonly aoDesautorizar?: () => void;
  readonly fetchImpl?: typeof fetch;
}

export function criarClienteApi(opcoes: OpcoesClienteApi): ClienteApi {
  const fetchBase = opcoes.fetchImpl ?? fetch;

  async function requisitarAutenticado<T>(caminho: string, init: RequestInit = {}): Promise<T> {
    const token = await opcoes.obterToken();
    if (!token) {
      opcoes.aoDesautorizar?.();
      throw new ErroNaoAutorizado();
    }

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const resp = await fetchBase(`${opcoes.buyerApiUrl}${caminho}`, {
      ...init,
      headers,
    });

    if (resp.status === 401) {
      opcoes.aoDesautorizar?.();
      throw new ErroNaoAutorizado();
    }

    const dados = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) {
      const msg = typeof dados.erro === 'string' ? dados.erro : `Erro HTTP ${String(resp.status)}`;
      throw new ErroApi(resp.status, msg);
    }

    return dados as T;
  }

  return {
    obterConfig: () => requisitarAutenticado<ConfigBackend>('/config'),

    criarTarefa: (pedido, tetoUsdc) =>
      requisitarAutenticado('/tarefas', {
        method: 'POST',
        body: JSON.stringify({
          pedido,
          ...(tetoUsdc !== undefined ? { opcoes: { tetoUsdc } } : {}),
        }),
      }),

    listarTarefas: async () => {
      const res = await requisitarAutenticado<{ tarefas: ResumoTarefaWeb[] }>('/tarefas');
      return res.tarefas;
    },

    buscarTarefa: (tarefaId) => requisitarAutenticado<DetalhesTarefaWeb>(`/tarefas/${tarefaId}`),

    listarOfertasSeller: async () => {
      const resp = await fetchBase(`${opcoes.sellerUrl}/ofertas`);
      if (!resp.ok) {
        throw new ErroApi(resp.status, 'Erro ao consultar ofertas públicas do seller');
      }
      const dados = (await resp.json()) as
        OfertaSellerPublica[] | { ofertas?: OfertaSellerPublica[] };
      return Array.isArray(dados) ? dados : (dados.ofertas ?? []);
    },
  };
}
