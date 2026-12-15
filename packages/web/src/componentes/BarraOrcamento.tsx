import { calcularEstadoOrcamento } from '../dominio/orcamento-ui.js';
import { IconeCarteira } from './Icones.js';

interface PropsBarraOrcamento {
  readonly tetoAtomico: string;
  readonly gastoAtomico: string;
  readonly reservadoAtomico: string;
  readonly disponivelAtomico: string;
}

const CLASSE_ESTADO: Record<string, string> = {
  DESATIVADO: 'badge-neutro',
  DISPONIVEL: 'badge-sucesso',
  LIMITE_PROXIMO: 'badge-aviso',
  ESGOTADO: 'badge-erro',
};

export function BarraOrcamento({
  tetoAtomico,
  gastoAtomico,
  reservadoAtomico,
  disponivelAtomico,
}: PropsBarraOrcamento) {
  const resumo = calcularEstadoOrcamento({
    tetoAtomico,
    gastoAtomico,
    reservadoAtomico,
    disponivelAtomico,
  });

  const usadoPct = Math.round(resumo.pctGasto + resumo.pctReservado);

  return (
    <section className="card" aria-label="Orçamento em tempo real">
      <div className="cabecalho-tarefa">
        <h3 className="titulo-com-icone">
          <IconeCarteira tamanho={16} />
          Orçamento (USDC)
        </h3>
        <span className={`badge ${CLASSE_ESTADO[resumo.estado] ?? 'badge-neutro'}`}>
          {resumo.rotuloEstado}
        </span>
      </div>

      <div
        className="barra-orcamento-trilha"
        role="progressbar"
        aria-label="Uso do orçamento da tarefa em USDC"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usadoPct}
      >
        {resumo.pctGasto > 0 && (
          <div
            className="barra-seg-gasto"
            style={{ width: `${String(resumo.pctGasto)}%` }}
            title={`Gasto confirmado: ${resumo.gastoUsdc} USDC`}
          />
        )}
        {resumo.pctReservado > 0 && (
          <div
            className="barra-seg-reservado"
            style={{ width: `${String(resumo.pctReservado)}%` }}
            title={`Reservado em liquidação: ${resumo.reservadoUsdc} USDC`}
          />
        )}
      </div>

      <div className="metricas">
        <div>
          <span>Teto</span>
          <strong className="tabular">{resumo.tetoUsdc} USDC</strong>
        </div>
        <div>
          <span>Gasto confirmado</span>
          <strong className="tabular">{resumo.gastoUsdc} USDC</strong>
        </div>
        <div>
          <span>Reservado</span>
          <strong className="tabular">{resumo.reservadoUsdc} USDC</strong>
        </div>
        <div>
          <span>Disponível</span>
          <strong className="tabular">{resumo.disponivelUsdc} USDC</strong>
        </div>
      </div>
    </section>
  );
}
