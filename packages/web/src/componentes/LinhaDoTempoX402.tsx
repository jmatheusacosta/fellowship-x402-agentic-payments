import type { EventoTarefaWeb } from '../api.js';
import {
  calcularStepperX402,
  mapearEventoX402,
  type CategoriaEventoX402,
} from '../dominio/timeline-x402.js';
import {
  IconeBloqueio,
  IconeCarteira,
  IconeCheck,
  IconeEscudo,
  IconeLinkExterno,
  IconeRelogio,
  IconeSeta,
} from './Icones.js';

interface PropsLinhaDoTempoX402 {
  readonly eventos: readonly EventoTarefaWeb[];
  readonly statusTarefa: string;
}

function iconeCategoria(cat: CategoriaEventoX402) {
  switch (cat) {
    case 'pagamento_confirmado':
      return <IconeCheck tamanho={15} />;
    case 'pagamento_bloqueado':
    case 'pagamento_falhou':
      return <IconeBloqueio tamanho={15} />;
    case 'pagamento_autorizado':
      return <IconeEscudo tamanho={15} />;
    case 'x402_oferta':
      return <IconeCarteira tamanho={15} />;
    case 'conclusao':
      return <IconeCheck tamanho={15} />;
    default:
      return <IconeSeta tamanho={14} />;
  }
}

function classeTimelineItem(cat: CategoriaEventoX402): string {
  switch (cat) {
    case 'pagamento_confirmado':
    case 'pagamento_autorizado':
    case 'conclusao':
      return 'sucesso';
    case 'pagamento_bloqueado':
    case 'pagamento_falhou':
      return 'bloqueio';
    case 'x402_oferta':
      return 'aviso';
    default:
      return '';
  }
}

export function LinhaDoTempoX402({ eventos, statusTarefa }: PropsLinhaDoTempoX402) {
  const etapas = calcularStepperX402(eventos, statusTarefa);
  const itens = eventos.map(mapearEventoX402);

  return (
    <section className="card">
      <h3>Linha do tempo x402</h3>

      <ol className="stepper-x402" aria-label="Etapas do fluxo x402">
        {etapas.map((etapa) => (
          <li key={etapa.id} className={`stepper-item stepper-${etapa.status}`}>
            <span className="stepper-ponto" aria-hidden="true" />
            <span className="stepper-titulo">{etapa.titulo}</span>
          </li>
        ))}
      </ol>

      <ul className="timeline">
        {itens.map((item, idx) => (
          <li
            key={`${item.horario}-${String(idx)}`}
            className={`timeline-item ${classeTimelineItem(item.categoria)} ${item.destaqueAlerta ? 'alerta-bloqueio' : ''}`}
          >
            <div className="timeline-conteudo">
              <div className="timeline-cabecalho">
                <span className="timeline-icone" aria-hidden="true">
                  {iconeCategoria(item.categoria)}
                </span>
                <strong>{item.titulo}</strong>
                {item.valorUsdc && (
                  <span className="badge badge-neutro tabular">{item.valorUsdc} USDC</span>
                )}
              </div>
              {item.detalhe && <p className="timeline-detalhe">{item.detalhe}</p>}
              {item.urlBaseScan && item.txHash && (
                <p className="timeline-detalhe">
                  <a
                    href={item.urlBaseScan}
                    target="_blank"
                    rel="noreferrer"
                    className="link-basescan"
                  >
                    <IconeLinkExterno tamanho={13} />
                    Ver transação na Base Sepolia ({item.txHash.slice(0, 10)}...)
                  </a>
                </p>
              )}
            </div>
            <span className="timeline-horario mono">
              <IconeRelogio tamanho={12} />
              {item.horario}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
