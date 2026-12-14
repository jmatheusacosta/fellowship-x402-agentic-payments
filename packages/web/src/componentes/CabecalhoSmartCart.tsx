import {
  IconeMarcaSmartCart,
  IconeNovaTarefa,
  IconeRelogio,
  IconeSair,
  IconeSeta,
  IconeVitrine,
} from './Icones.js';

export type AbaSmartCart = 'nova' | 'tarefa' | 'historico' | 'ofertas';

interface PropsCabecalhoSmartCart {
  readonly rede: string;
  readonly abaAtiva: AbaSmartCart;
  readonly temTarefaSelecionada: boolean;
  readonly aoMudarAba: (aba: AbaSmartCart) => void;
  readonly aoSair: () => void;
}

export function CabecalhoSmartCart({
  rede,
  abaAtiva,
  temTarefaSelecionada,
  aoMudarAba,
  aoSair,
}: PropsCabecalhoSmartCart) {
  const rotuloRede = rede === 'eip155:84532' ? `Base Sepolia · ${rede}` : rede;

  return (
    <header className="topbar">
      <div className="topbar-conteudo">
        <div className="marca-grupo">
          <div className="marca-logo" aria-hidden="true">
            <IconeMarcaSmartCart tamanho={20} />
          </div>
          <div className="marca-textos">
            <div className="marca-titulo-linha">
              <strong className="marca-nome">SmartCart</strong>
              <span className="rede-pill">{rotuloRede}</span>
            </div>
            <span className="marca-subtitulo">Agente de Compras x402</span>
          </div>
        </div>

        <nav className="menu" aria-label="Navegação principal">
          <button
            type="button"
            className={`btn-nav ${abaAtiva === 'nova' ? 'ativo' : ''}`}
            aria-current={abaAtiva === 'nova' ? 'page' : undefined}
            onClick={() => {
              aoMudarAba('nova');
            }}
          >
            <IconeNovaTarefa tamanho={15} />
            Nova tarefa
          </button>

          {temTarefaSelecionada && (
            <button
              type="button"
              className={`btn-nav ${abaAtiva === 'tarefa' ? 'ativo' : ''}`}
              aria-current={abaAtiva === 'tarefa' ? 'page' : undefined}
              onClick={() => {
                aoMudarAba('tarefa');
              }}
            >
              <IconeSeta tamanho={15} />
              Tarefa atual
            </button>
          )}

          <button
            type="button"
            className={`btn-nav ${abaAtiva === 'historico' ? 'ativo' : ''}`}
            aria-current={abaAtiva === 'historico' ? 'page' : undefined}
            onClick={() => {
              aoMudarAba('historico');
            }}
          >
            <IconeRelogio tamanho={15} />
            Histórico
          </button>

          <button
            type="button"
            className={`btn-nav ${abaAtiva === 'ofertas' ? 'ativo' : ''}`}
            aria-current={abaAtiva === 'ofertas' ? 'page' : undefined}
            onClick={() => {
              aoMudarAba('ofertas');
            }}
          >
            <IconeVitrine tamanho={15} />
            Ofertas do seller
          </button>

          <button type="button" className="secundario" onClick={aoSair}>
            <IconeSair tamanho={15} />
            Sair
          </button>
        </nav>
      </div>
    </header>
  );
}
