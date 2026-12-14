import { useEffect, useState } from 'react';
import type { ClienteApi, OfertaSellerPublica, ResumoTarefaWeb } from '../api.js';

interface PropsTelaHistorico {
  readonly api: ClienteApi;
  readonly aoSelecionar: (tarefaId: string) => void;
}

export function TelaHistorico({ api, aoSelecionar }: PropsTelaHistorico) {
  const [tarefas, setTarefas] = useState<ResumoTarefaWeb[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    api
      .listarTarefas()
      .then((lista) => {
        if (ativo) {
          setTarefas(lista);
        }
      })
      .catch((err: unknown) => {
        if (ativo) {
          setErro(err instanceof Error ? err.message : 'Erro ao listar histórico');
        }
      });
    return () => {
      ativo = false;
    };
  }, [api]);

  return (
    <section className="card">
      <h2>Histórico de tarefas</h2>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {tarefas.length === 0 ? (
        <p>Nenhuma tarefa executada ainda.</p>
      ) : (
        <ul className="lista-historico">
          {tarefas.map((t) => (
            <li key={t.tarefaId}>
              <button
                type="button"
                className="item-historico"
                onClick={() => {
                  aoSelecionar(t.tarefaId);
                }}
              >
                <span>{t.pedido}</span>
                <span>
                  {t.status} · {t.gastoUsdc}/{t.tetoUsdc} USDC
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TelaOfertas({ api }: { readonly api: ClienteApi }) {
  const [ofertas, setOfertas] = useState<OfertaSellerPublica[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    api
      .listarOfertasSeller()
      .then((lista) => {
        if (ativo) {
          setOfertas(lista);
        }
      })
      .catch((err: unknown) => {
        if (ativo) {
          setErro(err instanceof Error ? err.message : 'Erro ao consultar ofertas');
        }
      })
      .finally(() => {
        if (ativo) {
          setCarregando(false);
        }
      });
    return () => {
      ativo = false;
    };
  }, [api]);

  return (
    <section className="card">
      <h2>Ofertas pagas do seller (público)</h2>
      <p className="subtitulo">
        Vitrine pública (<code>GET /ofertas</code>) com preço em USDC, cobertura e frequência de
        atualização de cada rota paga.
      </p>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {carregando ? (
        <p>Carregando ofertas...</p>
      ) : ofertas.length === 0 ? (
        <p>Nenhuma oferta disponível no momento.</p>
      ) : (
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>Preço (USDC)</th>
                <th>Cobertura</th>
                <th>Atualização</th>
                <th>Quando usar</th>
              </tr>
            </thead>
            <tbody>
              {ofertas.map((o) => (
                <tr key={o.id}>
                  <td>
                    <code>
                      {o.metodo} {o.caminho}
                    </code>
                  </td>
                  <td>{o.preco?.usdc ?? o.precoUSDC ?? '-'}</td>
                  <td>{o.cobertura}</td>
                  <td>{o.atualizacao}</td>
                  <td>{o.util ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
