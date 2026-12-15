import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ClienteApi, ResumoTarefaWeb } from '../api.js';
import { formatarUsdcDeAtomico } from '../dominio/orcamento-ui.js';
import { IconeRelogio } from './Icones.js';

interface PropsTelaHistorico {
  readonly api: ClienteApi;
  readonly aoSelecionar: (tarefaId: string) => void;
  readonly aoCriarNova?: () => void;
}

type FiltroStatus = 'TODAS' | 'CONCLUIDA' | 'EM_ANDAMENTO' | 'FALHOU';

const CLASSE_STATUS: Record<ResumoTarefaWeb['status'], string> = {
  PENDENTE: 'badge-neutro',
  EXECUTANDO: 'badge-aviso',
  CONCLUIDA: 'badge-sucesso',
  FALHOU: 'badge-erro',
};

const FORMATADOR_DATA = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatarDataPtBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  return FORMATADOR_DATA.format(d);
}

function somarGastosAtomicos(tarefas: readonly ResumoTarefaWeb[]): string {
  let soma = 0n;
  for (const t of tarefas) {
    if (/^\d+$/.test(t.gastoAtomico)) {
      soma += BigInt(t.gastoAtomico);
    }
  }
  return formatarUsdcDeAtomico(soma.toString());
}

function calcularProporcaoGasto(gastoAtomico: string, tetoAtomico: string): number {
  if (!/^\d+$/.test(gastoAtomico) || !/^\d+$/.test(tetoAtomico)) {
    return 0;
  }
  const teto = BigInt(tetoAtomico);
  if (teto <= 0n) {
    return 0;
  }
  const gasto = BigInt(gastoAtomico);
  return Math.min(100, Number((gasto * 100n) / teto));
}

export function TelaHistorico({ api, aoSelecionar, aoCriarNova }: PropsTelaHistorico) {
  const [tarefas, setTarefas] = useState<ResumoTarefaWeb[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('TODAS');
  const [busca, setBusca] = useState('');

  const carregarHistorico = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const lista = await api.listarTarefas();
      setTarefas(lista);
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao listar histórico');
    } finally {
      setCarregando(false);
    }
  }, [api]);

  useEffect(() => {
    void carregarHistorico();
  }, [carregarHistorico]);

  const totalConcluidas = useMemo(
    () => tarefas.filter((t) => t.status === 'CONCLUIDA').length,
    [tarefas],
  );
  const totalGastoUsdc = useMemo(() => somarGastosAtomicos(tarefas), [tarefas]);

  const tarefasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return tarefas.filter((t) => {
      if (filtroStatus === 'CONCLUIDA' && t.status !== 'CONCLUIDA') {
        return false;
      }
      if (filtroStatus === 'EM_ANDAMENTO' && t.status !== 'PENDENTE' && t.status !== 'EXECUTANDO') {
        return false;
      }
      if (filtroStatus === 'FALHOU' && t.status !== 'FALHOU') {
        return false;
      }
      if (
        termo &&
        !t.pedido.toLowerCase().includes(termo) &&
        !t.tarefaId.toLowerCase().includes(termo)
      ) {
        return false;
      }
      return true;
    });
  }, [busca, filtroStatus, tarefas]);

  return (
    <section className="card">
      <div className="cabecalho-tarefa">
        <div>
          <h2 className="titulo-com-icone" style={{ marginBottom: '0.25rem' }}>
            <IconeRelogio tamanho={18} />
            Histórico de tarefas
          </h2>
          <p className="subtitulo" style={{ margin: 0 }}>
            Consultas executadas pela sua conta, com auditoria de saldo e gasto em USDC.
          </p>
        </div>
        <button
          type="button"
          className="secundario"
          disabled={carregando}
          onClick={() => {
            void carregarHistorico();
          }}
        >
          Atualizar
        </button>
      </div>

      <div className="metricas">
        <div>
          <span>Total de tarefas</span>
          <strong className="tabular">{tarefas.length}</strong>
        </div>
        <div>
          <span>Concluídas</span>
          <strong className="tabular">{totalConcluidas}</strong>
        </div>
        <div>
          <span>Gasto acumulado</span>
          <strong className="tabular">{totalGastoUsdc} USDC</strong>
        </div>
      </div>

      <div className="controles-historico">
        <div className="filtros-grupo" role="group" aria-label="Filtrar por status">
          {(
            [
              ['TODAS', 'Todas'],
              ['CONCLUIDA', 'Concluídas'],
              ['EM_ANDAMENTO', 'Em andamento'],
              ['FALHOU', 'Falhou'],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              className={`btn-nav btn-compacto ${filtroStatus === valor ? 'ativo' : ''}`}
              onClick={() => {
                setFiltroStatus(valor);
              }}
            >
              {rotulo}
            </button>
          ))}
        </div>

        <input
          type="search"
          aria-label="Buscar no histórico"
          placeholder="Buscar por produto, CEP ou ID..."
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
          }}
          className="busca-historico"
        />
      </div>

      {erro && (
        <div className="alerta-com-acao" role="alert">
          <p className="erro" style={{ flex: 1 }}>
            {erro}
          </p>
          <button
            type="button"
            className="secundario"
            onClick={() => {
              void carregarHistorico();
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {carregando ? (
        <div className="lista-historico" aria-busy="true" aria-label="Carregando histórico">
          {[1, 2, 3].map((n) => (
            <div key={n} className="item-historico skeleton-card">
              <div className="skeleton-linha media" />
              <div className="skeleton-linha curta" />
            </div>
          ))}
        </div>
      ) : !erro && tarefas.length === 0 ? (
        <div className="estado-vazio">
          <p className="subtitulo" style={{ margin: 0 }}>
            Nenhuma tarefa executada ainda.
          </p>
          {aoCriarNova && (
            <button type="button" onClick={aoCriarNova}>
              Criar primeira tarefa
            </button>
          )}
        </div>
      ) : !erro && tarefasFiltradas.length === 0 ? (
        <div className="estado-vazio">
          <p className="subtitulo" style={{ margin: 0 }}>
            Nenhuma tarefa corresponde aos filtros aplicados.
          </p>
          <button
            type="button"
            className="secundario"
            onClick={() => {
              setFiltroStatus('TODAS');
              setBusca('');
            }}
          >
            Limpar filtros
          </button>
        </div>
      ) : !erro ? (
        <ul className="lista-historico">
          {tarefasFiltradas.map((t) => {
            const pct = calcularProporcaoGasto(t.gastoAtomico, t.tetoAtomico);
            const gastoZero = t.status === 'CONCLUIDA' && t.gastoAtomico === '0';

            return (
              <li key={t.tarefaId}>
                <button
                  type="button"
                  className="item-historico item-historico-card"
                  onClick={() => {
                    aoSelecionar(t.tarefaId);
                  }}
                >
                  <div className="historico-principal">
                    <div className="historico-meta-linha">
                      <span className={`badge ${CLASSE_STATUS[t.status]}`}>{t.status}</span>
                      <span className="mono historico-id">{t.tarefaId.slice(0, 10)}</span>
                      <span className="historico-data tabular">{formatarDataPtBr(t.criadoEm)}</span>
                      {gastoZero && <span className="badge badge-sucesso">Gasto zero</span>}
                    </div>
                    <p className="historico-pedido">{t.pedido}</p>
                  </div>

                  <div className="historico-orcamento">
                    <span className="tabular">
                      <strong>{t.gastoUsdc}</strong> / {t.tetoUsdc} USDC
                    </span>
                    <div className="mini-barra" aria-hidden="true">
                      <div className="mini-barra-preenchida" style={{ width: `${String(pct)}%` }} />
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
