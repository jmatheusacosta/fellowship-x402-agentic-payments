import { useCallback, useEffect, useState } from 'react';
import type { ClienteApi, OfertaSellerPublica } from '../api.js';
import { IconeVitrine } from './Icones.js';

interface PropsTelaOfertas {
  readonly api: ClienteApi;
}

function resumirEndereco(endereco?: string): string | undefined {
  if (!endereco || endereco.length < 12) {
    return endereco;
  }
  return `${endereco.slice(0, 6)}...${endereco.slice(-4)}`;
}

export function TelaOfertas({ api }: PropsTelaOfertas) {
  const [ofertas, setOfertas] = useState<OfertaSellerPublica[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const carregarOfertas = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const lista = await api.listarOfertasSeller();
      setOfertas(lista);
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : 'Erro ao consultar ofertas');
    } finally {
      setCarregando(false);
    }
  }, [api]);

  useEffect(() => {
    void carregarOfertas();
  }, [carregarOfertas]);

  return (
    <section className="card">
      <div className="cabecalho-tarefa">
        <div>
          <h2 className="titulo-com-icone" style={{ marginBottom: '0.35rem' }}>
            <IconeVitrine tamanho={18} />
            Ofertas pagas do seller
          </h2>
          <p className="subtitulo" style={{ margin: 0 }}>
            Vitrine pública (<code>GET /ofertas</code>, sem necessidade de login) para o SmartCart
            inspecionar preço, cobertura e atualização antes de pagar.
          </p>
        </div>
      </div>

      <div className="faixa-protocolo" aria-label="Especificação do protocolo">
        <span>
          Rede: <strong className="mono">Base Sepolia · eip155:84532</strong>
        </span>
        <span>
          Ativo: <strong>USDC</strong>
        </span>
        <span>
          Protocolo: <strong className="mono">x402 v2 · scheme exact</strong>
        </span>
        <span>
          Endpoint: <strong className="mono">GET /ofertas</strong>
        </span>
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
              void carregarOfertas();
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {carregando ? (
        <div className="ofertas-grid" aria-busy="true" aria-label="Carregando ofertas">
          {[1, 2, 3].map((n) => (
            <div key={n} className="oferta-card skeleton-card">
              <div className="skeleton-linha curta" />
              <div className="skeleton-linha media" />
              <div className="skeleton-linha longa" />
            </div>
          ))}
        </div>
      ) : !erro && ofertas.length === 0 ? (
        <div className="estado-vazio">
          <p className="subtitulo" style={{ margin: 0 }}>
            Nenhuma oferta paga publicada pelo seller no momento.
          </p>
        </div>
      ) : !erro ? (
        <div className="ofertas-grid">
          {ofertas.map((o) => {
            const precoUsdc = o.preco?.usdc ?? o.precoUSDC ?? '-';
            const atomico = o.preco?.atomico;
            const tempoReal = o.atualizacao.toLowerCase().includes('tempo real');
            const payToCurto = resumirEndereco(o.payTo);

            return (
              <article key={o.id} className="oferta-card">
                <div className="oferta-topo">
                  <span
                    className={`badge ${o.metodo.toUpperCase() === 'GET' ? 'badge-sucesso' : 'badge-marca'}`}
                  >
                    {o.metodo.toUpperCase()}
                  </span>
                  <code className="oferta-caminho">{o.caminho}</code>
                </div>

                <div className="oferta-preco-bloco">
                  <strong className="oferta-preco tabular">{precoUsdc} USDC</strong>
                  {atomico && (
                    <span className="oferta-atomico mono">{atomico} unidades atômicas</span>
                  )}
                </div>

                <dl className="oferta-meta">
                  <div>
                    <dt>Cobertura</dt>
                    <dd>{o.cobertura}</dd>
                  </div>
                  <div>
                    <dt>Atualização</dt>
                    <dd>
                      <span className={`badge ${tempoReal ? 'badge-sucesso' : 'badge-neutro'}`}>
                        {o.atualizacao}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Quando o agente decide comprar</dt>
                    <dd>{o.util ?? 'Sob demanda durante análise do pedido'}</dd>
                  </div>
                  {payToCurto && (
                    <div>
                      <dt>Recebedor (payTo)</dt>
                      <dd className="mono">{payToCurto}</dd>
                    </div>
                  )}
                </dl>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
