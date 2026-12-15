import type { EventoTarefaWeb } from '../api.js';
import { formatarUsdcDeAtomico } from './orcamento-ui.js';

export type CategoriaEventoX402 =
  | 'inicio'
  | 'gratuito'
  | 'x402_oferta'
  | 'pagamento_autorizado'
  | 'pagamento_confirmado'
  | 'pagamento_bloqueado'
  | 'pagamento_falhou'
  | 'calculo'
  | 'conclusao';

export interface ItemTimelineX402 {
  readonly categoria: CategoriaEventoX402;
  readonly horario: string;
  readonly titulo: string;
  readonly detalhe?: string;
  readonly valorUsdc?: string;
  readonly txHash?: string;
  readonly urlBaseScan?: string;
  readonly destaqueAlerta?: boolean;
}

export type StatusEtapaStepper = 'concluida' | 'ativa' | 'pulada' | 'bloqueada' | 'pendente';

export interface EtapaStepperX402 {
  readonly id: 'catalogo' | 'analise_402' | 'liquidacao' | 'recomendacao';
  readonly titulo: string;
  readonly status: StatusEtapaStepper;
}

const ENDPOINTS_FERRAMENTA: Record<string, { endpoint: string; precoUsdc: string }> = {
  comprar_cupons_agregador: { endpoint: 'GET /agregador/cupons', precoUsdc: '0.01' },
  comprar_cupom_loja: { endpoint: 'POST /loja/cupons/aplicaveis', precoUsdc: '0.03' },
  comprar_cotacao_frete: { endpoint: 'POST /entregas/cotacoes', precoUsdc: '0.02' },
};

const MOTIVOS_BLOQUEIO: Record<string, string> = {
  TETO_INSUFICIENTE: 'Teto insuficiente — bloqueado antes da assinatura KMS',
  COMPRAS_DESATIVADAS: 'Compras desativadas (teto 0 USDC)',
  FORNECEDOR_NAO_CONFIAVEL: 'Fornecedor fora da lista confiável local',
  REDE_INVALIDA: 'Rede divergente de Base Sepolia (eip155:84532)',
  ATIVO_INVALIDO: 'Ativo diferente de USDC oficial na Base Sepolia',
};

function lerString(det: Record<string, unknown>, chave: string, padrao = ''): string {
  const v = det[chave];
  return typeof v === 'string' ? v : padrao;
}

function lerNumero(det: Record<string, unknown>, chave: string): number | undefined {
  const v = det[chave];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function formatarHorario(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '--:--:--';
  }
  return d.toISOString().slice(11, 19);
}

function formatarBrlSimples(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`;
}

export function mapearEventoX402(ev: EventoTarefaWeb): ItemTimelineX402 {
  const det = ev.detalhes;
  const horario = formatarHorario(ev.timestamp);

  switch (ev.tipo) {
    case 'TAREFA_CRIADA':
      return {
        categoria: 'inicio',
        horario,
        titulo: 'Tarefa criada na fila',
        detalhe: 'Orçamento inicializado com reserva atômica no DynamoDB',
      };
    case 'CATALOGO_CONSULTADO':
      return {
        categoria: 'gratuito',
        horario,
        titulo: 'Catálogo gratuito consultado',
        detalhe: 'GET /catalogo (0 USDC)',
      };
    case 'DECISAO_AGENTE': {
      const ferramenta = lerString(det, 'ferramenta');
      if (ferramenta === 'consultar_catalogo' || ferramenta === 'listar_ofertas_pagas') {
        return {
          categoria: 'gratuito',
          horario,
          titulo:
            ferramenta === 'consultar_catalogo'
              ? 'Consulta gratuita ao catálogo'
              : 'Consulta gratuita de ofertas x402',
          detalhe: `${ferramenta} (0 USDC)`,
        };
      }
      if (ferramenta === 'calcular_preco_final') {
        const entrada =
          typeof det.entrada === 'object' && det.entrada !== null
            ? (det.entrada as Record<string, unknown>)
            : det;
        const loja = lerString(entrada, 'loja');
        const sub = lerNumero(entrada, 'subtotalCentavos') ?? lerNumero(entrada, 'precoCentavos');
        const desc = lerNumero(entrada, 'descontoCentavos') ?? 0;
        const frete = lerNumero(entrada, 'freteCentavos') ?? 0;
        const detalhe =
          sub !== undefined
            ? `${loja ? `${loja}: ` : ''}${formatarBrlSimples(sub)} − ${formatarBrlSimples(desc)} + ${formatarBrlSimples(frete)} = ${formatarBrlSimples(sub - desc + frete)}`
            : 'Cálculo determinístico de preço final';
        return {
          categoria: 'calculo',
          horario,
          titulo: 'Cálculo do preço final',
          detalhe,
        };
      }
      const infoEndpoint = ENDPOINTS_FERRAMENTA[ferramenta];
      if (infoEndpoint) {
        return {
          categoria: 'x402_oferta',
          horario,
          titulo: `Requisição x402 (${infoEndpoint.endpoint})`,
          detalhe: `Ferramenta ${ferramenta}`,
          valorUsdc: infoEndpoint.precoUsdc,
        };
      }
      return {
        categoria: 'x402_oferta',
        horario,
        titulo: `Ferramenta acionada: ${ferramenta || 'desconhecida'}`,
      };
    }
    case 'PAGAMENTO_AUTORIZADO': {
      const valorAtomico = lerString(det, 'valorAtomico');
      const fornecedor = lerString(det, 'fornecedorId') || lerString(det, 'recurso');
      return {
        categoria: 'pagamento_autorizado',
        horario,
        titulo: `Pagamento autorizado${fornecedor ? ` (${fornecedor})` : ''}`,
        detalhe: 'Reserva atômica aprovada e assinatura EIP-3009 no AWS KMS',
        ...(valorAtomico ? { valorUsdc: formatarUsdcDeAtomico(valorAtomico) } : {}),
      };
    }
    case 'PAGAMENTO_CONFIRMADO': {
      const valorAtomico = lerString(det, 'valorAtomico');
      const fornecedor = lerString(det, 'fornecedorId') || lerString(det, 'recurso');
      const txHash = lerString(det, 'txHash');
      return {
        categoria: 'pagamento_confirmado',
        horario,
        titulo: `Pagamento confirmado${fornecedor ? ` (${fornecedor})` : ''}`,
        detalhe: 'Liquidação on-chain concluída na Base Sepolia',
        ...(valorAtomico ? { valorUsdc: formatarUsdcDeAtomico(valorAtomico) } : {}),
        ...(txHash
          ? {
              txHash,
              urlBaseScan: `https://sepolia.basescan.org/tx/${txHash}`,
            }
          : {}),
      };
    }
    case 'PAGAMENTO_BLOQUEADO': {
      const motivoCod = lerString(det, 'motivo', 'BLOQUEADO');
      const motivoAmigavel = MOTIVOS_BLOQUEIO[motivoCod] ?? lerString(det, 'mensagem', motivoCod);
      return {
        categoria: 'pagamento_bloqueado',
        horario,
        titulo: `Pagamento bloqueado: ${motivoCod}`,
        detalhe: motivoAmigavel,
        destaqueAlerta: true,
      };
    }
    case 'PAGAMENTO_FALHOU': {
      const motivo = lerString(det, 'motivo', 'Falha na liquidação');
      return {
        categoria: 'pagamento_falhou',
        horario,
        titulo: `Pagamento falhou: ${motivo}`,
        detalhe: 'Reserva liberada automaticamente para o saldo da tarefa',
      };
    }
    case 'RESPOSTA_FINAL':
    case 'TAREFA_CONCLUIDA':
      return {
        categoria: 'conclusao',
        horario,
        titulo: 'Resposta final gerada',
      };
    case 'ERRO':
      return {
        categoria: 'pagamento_falhou',
        horario,
        titulo: 'Erro na execução da tarefa',
        detalhe: lerString(det, 'motivo') || lerString(det, 'mensagem'),
        destaqueAlerta: true,
      };
    default:
      return {
        categoria: 'inicio',
        horario,
        titulo: ev.tipo,
      };
  }
}

export function calcularStepperX402(
  eventos: readonly EventoTarefaWeb[],
  statusTarefa: string,
): readonly EtapaStepperX402[] {
  const concluiu = statusTarefa === 'CONCLUIDA';
  const temCatalogo = eventos.some(
    (e) =>
      e.tipo === 'CATALOGO_CONSULTADO' ||
      (e.tipo === 'DECISAO_AGENTE' && lerString(e.detalhes, 'ferramenta') === 'consultar_catalogo'),
  );
  const temConfirmado = eventos.some((e) => e.tipo === 'PAGAMENTO_CONFIRMADO');
  const temBloqueio = eventos.some((e) => e.tipo === 'PAGAMENTO_BLOQUEADO');
  const temOferta402 =
    temConfirmado ||
    temBloqueio ||
    eventos.some(
      (e) =>
        e.tipo === 'PAGAMENTO_AUTORIZADO' ||
        (e.tipo === 'DECISAO_AGENTE' &&
          lerString(e.detalhes, 'ferramenta') in ENDPOINTS_FERRAMENTA),
    );

  const statusCatalogo: StatusEtapaStepper = temCatalogo || concluiu ? 'concluida' : 'ativa';

  const statusAnalise: StatusEtapaStepper = temOferta402
    ? 'concluida'
    : concluiu
      ? 'pulada'
      : 'pendente';

  let statusLiquidacao: StatusEtapaStepper = 'pendente';
  if (temBloqueio && !temConfirmado) {
    statusLiquidacao = 'bloqueada';
  } else if (temConfirmado) {
    statusLiquidacao = 'concluida';
  } else if (concluiu) {
    statusLiquidacao = 'pulada';
  }

  const statusRecomendacao: StatusEtapaStepper = concluiu
    ? 'concluida'
    : statusTarefa === 'FALHOU'
      ? 'bloqueada'
      : 'pendente';

  return [
    { id: 'catalogo', titulo: 'Catálogo grátis', status: statusCatalogo },
    { id: 'analise_402', titulo: 'Análise & 402', status: statusAnalise },
    { id: 'liquidacao', titulo: 'Liquidação x402', status: statusLiquidacao },
    { id: 'recomendacao', titulo: 'Recomendação final', status: statusRecomendacao },
  ];
}
