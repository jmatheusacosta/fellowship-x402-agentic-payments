import type { DetalhesTarefaWeb } from '../api.js';

export interface ResumoDecisaoUi {
  readonly lojaRecomendada?: string;
  readonly precoFinalCentavos?: number;
  readonly economiaCentavos?: number;
  readonly economiaPercentual?: number;
  readonly resumoEconomiaLabel: string;
  readonly consultasPagasCount: number;
  readonly consultasBloqueadasCount: number;
  readonly totalGastoUsdc: string;
}

const NOMES_LOJA: Record<string, string> = {
  'loja-a': 'Loja Aurora (A)',
  'loja-b': 'Loja Boreal (B)',
  'loja-c': 'Loja Cometa (C)',
};

function lerNum(obj: Record<string, unknown>, chave: string): number | undefined {
  const v = obj[chave];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function formatarReaisSimples(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`;
}

function extrairLojaDaResposta(resposta?: string): string | undefined {
  if (!resposta) {
    return undefined;
  }
  const match = /\b(Loja\s+[ABC]|Loja\s+Aurora|Loja\s+Boreal|Loja\s+Cometa|loja-[abc])\b/i.exec(
    resposta,
  );
  if (!match?.[1]) {
    return undefined;
  }
  const bruto = match[1].toLowerCase();
  if (bruto.includes('aurora') || bruto.endsWith('a')) {
    return 'Loja Aurora (A)';
  }
  if (bruto.includes('boreal') || bruto.endsWith('b')) {
    return 'Loja Boreal (B)';
  }
  if (bruto.includes('cometa') || bruto.endsWith('c')) {
    return 'Loja Cometa (C)';
  }
  return match[1];
}

/**
 * Extrai resumo executivo da recomendação e economia em R$ usando apenas dados
 * observáveis nos eventos e na resposta, sem inventar números quando ausentes.
 */
export function extrairResumoDecisao(tarefa: DetalhesTarefaWeb): ResumoDecisaoUi {
  const consultasPagasCount = tarefa.eventos.filter(
    (e) => e.tipo === 'PAGAMENTO_CONFIRMADO',
  ).length;
  const consultasBloqueadasCount = tarefa.eventos.filter(
    (e) => e.tipo === 'PAGAMENTO_BLOQUEADO',
  ).length;

  const calculos: {
    loja: string;
    subtotal: number;
    desconto: number;
    frete: number;
    total: number;
  }[] = [];

  for (const ev of tarefa.eventos) {
    if (ev.tipo !== 'DECISAO_AGENTE' || ev.detalhes.ferramenta !== 'calcular_preco_final') {
      continue;
    }
    const entrada =
      typeof ev.detalhes.entrada === 'object' && ev.detalhes.entrada !== null
        ? (ev.detalhes.entrada as Record<string, unknown>)
        : ev.detalhes;
    const lojaRaw = typeof entrada.loja === 'string' ? entrada.loja : '';
    const sub = lerNum(entrada, 'subtotalCentavos') ?? lerNum(entrada, 'precoCentavos');
    const desc = lerNum(entrada, 'descontoCentavos') ?? 0;
    const frete = lerNum(entrada, 'freteCentavos') ?? 0;

    if (lojaRaw && sub !== undefined) {
      calculos.push({
        loja: NOMES_LOJA[lojaRaw] ?? lojaRaw,
        subtotal: sub,
        desconto: desc,
        frete,
        total: sub - desc + frete,
      });
    }
  }

  let lojaRecomendada = extrairLojaDaResposta(tarefa.resposta);
  let precoFinalCentavos: number | undefined;
  let economiaCentavos: number | undefined;
  let economiaPercentual: number | undefined;

  if (calculos.length > 0) {
    const ordenada = [...calculos].sort((a, b) => a.total - b.total);
    const melhor = ordenada[0];
    if (melhor) {
      lojaRecomendada = lojaRecomendada ?? melhor.loja;
      precoFinalCentavos = melhor.total;
      const maiorTotalConcorrente = ordenada[ordenada.length - 1]?.total ?? melhor.total;
      const referencia = Math.max(melhor.subtotal, maiorTotalConcorrente);
      if (referencia > melhor.total) {
        economiaCentavos = referencia - melhor.total;
        economiaPercentual = Number(((economiaCentavos / referencia) * 100).toFixed(1));
      }
    }
  }

  let resumoEconomiaLabel = 'Recomendação concluída';
  if (consultasBloqueadasCount > 0) {
    resumoEconomiaLabel = 'Decisão com ressalva · consulta bloqueada pelo teto';
  } else if (economiaCentavos !== undefined && economiaCentavos > 0) {
    resumoEconomiaLabel = `Economia de ${formatarReaisSimples(economiaCentavos)} frente à alternativa mais cara/etiqueta`;
  } else if (consultasPagasCount === 0 && tarefa.gastoUsdc === '0') {
    resumoEconomiaLabel = 'Economia preservada · R$ 0 em consultas pagas';
  }

  return {
    ...(lojaRecomendada ? { lojaRecomendada } : {}),
    ...(precoFinalCentavos !== undefined ? { precoFinalCentavos } : {}),
    ...(economiaCentavos !== undefined ? { economiaCentavos } : {}),
    ...(economiaPercentual !== undefined ? { economiaPercentual } : {}),
    resumoEconomiaLabel,
    consultasPagasCount,
    consultasBloqueadasCount,
    totalGastoUsdc: tarefa.gastoUsdc,
  };
}
