import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { DetalhesTarefaWeb } from '../api.js';
import { extrairResumoDecisao } from '../dominio/resumo-decisao.js';
import { IconeCheck } from './Icones.js';

interface PropsCardRecomendacao {
  readonly tarefa: DetalhesTarefaWeb;
}

function formatarBRL(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`;
}

export function CardRecomendacao({ tarefa }: PropsCardRecomendacao) {
  if (!tarefa.resposta) {
    return null;
  }

  const resumo = extrairResumoDecisao(tarefa);

  return (
    <section className="card resposta-card">
      <div className="faixa-executiva">
        <div className="faixa-item">
          <span className="faixa-rotulo">Recomendação SmartCart</span>
          <strong className="faixa-valor">
            {resumo.lojaRecomendada ?? 'Análise concluída'}
            {resumo.precoFinalCentavos !== undefined
              ? ` · ${formatarBRL(resumo.precoFinalCentavos)}`
              : ''}
          </strong>
        </div>

        <div className="faixa-item">
          <span className="faixa-rotulo">Economia estimada</span>
          <span
            className={`badge ${resumo.consultasBloqueadasCount > 0 ? 'badge-aviso' : 'badge-sucesso'}`}
          >
            <IconeCheck tamanho={13} />
            {resumo.resumoEconomiaLabel}
          </span>
        </div>

        <div className="faixa-item">
          <span className="faixa-rotulo">Custo x402 (ledger)</span>
          <strong className="faixa-valor tabular">
            {resumo.totalGastoUsdc} / {tarefa.tetoUsdc} USDC
          </strong>
        </div>
      </div>

      <div className="resposta">
        <h3>Resultado do agente</h3>
        <div className="markdown-corpo">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{tarefa.resposta}</ReactMarkdown>
        </div>
      </div>
    </section>
  );
}
