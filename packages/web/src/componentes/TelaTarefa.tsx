import { useEffect, useState } from 'react';
import type { ClienteApi, DetalhesTarefaWeb } from '../api.js';
import { BarraOrcamento } from './BarraOrcamento.js';
import { CardRecomendacao } from './CardRecomendacao.js';
import { LinhaDoTempoX402 } from './LinhaDoTempoX402.js';

interface PropsTelaTarefa {
  readonly api: ClienteApi;
  readonly tarefaId: string;
  readonly aoNovaConsulta?: () => void;
}

const CLASSE_STATUS: Record<string, string> = {
  PENDENTE: 'badge-neutro',
  EXECUTANDO: 'badge-aviso',
  CONCLUIDA: 'badge-sucesso',
  FALHOU: 'badge-erro',
};

export function TelaTarefa({ api, tarefaId, aoNovaConsulta }: PropsTelaTarefa) {
  const [tarefa, setTarefa] = useState<DetalhesTarefaWeb | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function carregar() {
      try {
        const dados = await api.buscarTarefa(tarefaId);
        if (!ativo) {
          return;
        }
        setTarefa(dados);
        setErro(null);
        if (dados.status === 'PENDENTE' || dados.status === 'EXECUTANDO') {
          timer = setTimeout(() => {
            void carregar();
          }, 1500);
        }
      } catch (err) {
        if (ativo) {
          setErro(err instanceof Error ? err.message : 'Erro ao consultar tarefa');
        }
      }
    }

    void carregar();

    return () => {
      ativo = false;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [api, tarefaId]);

  if (erro) {
    return (
      <section className="card">
        <p className="erro" role="alert">
          {erro}
        </p>
      </section>
    );
  }

  if (!tarefa) {
    return (
      <section className="card estado-carregando" aria-busy="true">
        <p className="subtitulo">Carregando tarefa...</p>
      </section>
    );
  }

  const emExecucao = tarefa.status === 'PENDENTE' || tarefa.status === 'EXECUTANDO';

  return (
    <div className="grade-tarefa">
      <div className="coluna-principal">
        <section className="card">
          <div className="cabecalho-tarefa">
            <h2 style={{ marginBottom: 0 }}>Tarefa {tarefa.tarefaId.slice(0, 8)}</h2>
            <span className={`badge ${CLASSE_STATUS[tarefa.status] ?? 'badge-neutro'}`}>
              {tarefa.status}
            </span>
          </div>

          {emExecucao && (
            <p className="aviso" aria-live="polite" style={{ marginTop: '0.75rem' }}>
              Agente em execução — atualizando em tempo real
            </p>
          )}

          <p className="pedido-texto" style={{ marginBottom: 0 }}>
            <strong>Pedido:</strong> {tarefa.pedido}
          </p>
        </section>

        {tarefa.status === 'CONCLUIDA' && <CardRecomendacao tarefa={tarefa} />}

        <LinhaDoTempoX402 eventos={tarefa.eventos} statusTarefa={tarefa.status} />
      </div>

      <aside className="coluna-lateral">
        <BarraOrcamento
          tetoAtomico={tarefa.tetoAtomico}
          gastoAtomico={tarefa.gastoAtomico}
          reservadoAtomico={tarefa.reservadoAtomico}
          disponivelAtomico={tarefa.disponivelAtomico}
        />

        <section className="card">
          <h3>Detalhes da execução</h3>
          <dl className="lista-meta">
            <div>
              <dt>ID completo</dt>
              <dd className="mono">{tarefa.tarefaId}</dd>
            </div>
            <div>
              <dt>Criada em</dt>
              <dd className="tabular">{tarefa.criadoEm}</dd>
            </div>
            <div>
              <dt>Atualizada em</dt>
              <dd className="tabular">{tarefa.atualizadoEm}</dd>
            </div>
          </dl>
          {aoNovaConsulta && (
            <button
              type="button"
              className="secundario"
              style={{ width: '100%', justifyContent: 'center', marginTop: '0.5rem' }}
              onClick={aoNovaConsulta}
            >
              Nova consulta
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}
