import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ClienteApi, DetalhesTarefaWeb, EventoTarefaWeb } from '../api.js';

function formatarUsdcDeAtomico(atomicoStr: string): string {
  const valor = BigInt(atomicoStr || '0');
  const inteiro = valor / 1_000_000n;
  const resto = valor % 1_000_000n;
  if (resto === 0n) {
    return inteiro.toString();
  }
  const fracao = resto.toString().padStart(6, '0').replace(/0+$/, '');
  return `${inteiro.toString()}.${fracao}`;
}

function lerCampo(det: Record<string, unknown>, campo: string, padrao = ''): string {
  const valor = det[campo];
  return typeof valor === 'string' ? valor : padrao;
}

function textoEvento(ev: EventoTarefaWeb): {
  icone: string;
  titulo: string;
  extra?: string;
  txHash?: string;
} {
  const det = ev.detalhes;
  switch (ev.tipo) {
    case 'PAGAMENTO_AUTORIZADO':
      return {
        icone: '✅',
        titulo: `Pagamento autorizado (${lerCampo(det, 'fornecedorId')})`,
      };
    case 'PAGAMENTO_BLOQUEADO': {
      const extra = lerCampo(det, 'mensagem');
      return {
        icone: '⛔',
        titulo: `Pagamento bloqueado: ${lerCampo(det, 'motivo', 'BLOQUEADO')}`,
        ...(extra ? { extra } : {}),
      };
    }
    case 'PAGAMENTO_CONFIRMADO': {
      const txHash = lerCampo(det, 'txHash');
      return {
        icone: '💸',
        titulo: `Pagamento confirmado (${lerCampo(det, 'fornecedorId')})`,
        ...(txHash ? { txHash } : {}),
      };
    }
    case 'PAGAMENTO_FALHOU':
      return {
        icone: '⚠️',
        titulo: `Pagamento falhou: ${lerCampo(det, 'motivo')}`,
      };
    case 'CATALOGO_CONSULTADO':
      return { icone: '🔎', titulo: 'Catálogo gratuito consultado' };
    case 'DECISAO_AGENTE':
      return { icone: '🤖', titulo: `Ferramenta acionada: ${lerCampo(det, 'ferramenta')}` };
    case 'RESPOSTA_FINAL':
      return { icone: '🏁', titulo: 'Resposta final gerada' };
    case 'TAREFA_CRIADA':
      return { icone: '📝', titulo: 'Tarefa criada na fila' };
    default:
      return { icone: '•', titulo: ev.tipo };
  }
}

interface PropsTelaTarefa {
  readonly api: ClienteApi;
  readonly tarefaId: string;
}

export function TelaTarefa({ api, tarefaId }: PropsTelaTarefa) {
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
      <section className="card">
        <p>Carregando tarefa...</p>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="cabecalho-tarefa">
        <h2>Tarefa {tarefa.tarefaId.slice(0, 8)}</h2>
        <span className={`badge status-${tarefa.status.toLowerCase()}`}>{tarefa.status}</span>
      </div>

      <p className="pedido-texto">
        <strong>Pedido:</strong> {tarefa.pedido}
      </p>

      <div className="metricas">
        <div>
          <span>Teto</span>
          <strong>{tarefa.tetoUsdc} USDC</strong>
        </div>
        <div>
          <span>Gasto</span>
          <strong>{tarefa.gastoUsdc} USDC</strong>
        </div>
        <div>
          <span>Disponível</span>
          <strong>{formatarUsdcDeAtomico(tarefa.disponivelAtomico)} USDC</strong>
        </div>
      </div>

      <h3>Linha do tempo</h3>
      <ul className="timeline">
        {tarefa.eventos.map((ev, idx) => {
          const info = textoEvento(ev);
          return (
            <li key={`${ev.timestamp}-${String(idx)}`}>
              <span className="icone">{info.icone}</span>
              <div>
                <strong>{info.titulo}</strong>
                {info.extra && <p className="detalhe-evento">{info.extra}</p>}
                {info.txHash && (
                  <p className="detalhe-evento">
                    <a
                      href={`https://sepolia.basescan.org/tx/${info.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ver transação na Base Sepolia ({info.txHash.slice(0, 10)}...)
                    </a>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {tarefa.resposta && (
        <div className="resposta-final">
          <h3>Resultado do agente</h3>
          <div className="markdown-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{tarefa.resposta}</ReactMarkdown>
          </div>
        </div>
      )}
    </section>
  );
}
