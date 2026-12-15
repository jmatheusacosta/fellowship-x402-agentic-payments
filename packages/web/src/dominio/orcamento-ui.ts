export type EstadoOrcamento = 'DESATIVADO' | 'DISPONIVEL' | 'LIMITE_PROXIMO' | 'ESGOTADO';

export interface ResumoOrcamentoUi {
  readonly tetoUsdc: string;
  readonly gastoUsdc: string;
  readonly reservadoUsdc: string;
  readonly disponivelUsdc: string;
  readonly pctGasto: number;
  readonly pctReservado: number;
  readonly pctDisponivel: number;
  readonly estado: EstadoOrcamento;
  readonly rotuloEstado: string;
}

const FATOR_USDC = 1_000_000n;

function parseAtomicoSeguro(valor: string): bigint {
  const limpo = valor.trim();
  if (!/^\d+$/.test(limpo)) {
    return 0n;
  }
  return BigInt(limpo);
}

/** Formata unidades atômicas (6 casas) para string decimal USDC limpa. */
export function formatarUsdcDeAtomico(atomicoStr: string): string {
  const valor = parseAtomicoSeguro(atomicoStr);
  const inteiro = valor / FATOR_USDC;
  const resto = valor % FATOR_USDC;
  if (resto === 0n) {
    return inteiro.toString();
  }
  const fracao = resto.toString().padStart(6, '0').replace(/0+$/, '');
  return `${inteiro.toString()}.${fracao}`;
}

/** Calcula percentuais e estado visual do orçamento sem perda de precisão. */
export function calcularEstadoOrcamento(params: {
  readonly tetoAtomico: string;
  readonly gastoAtomico: string;
  readonly reservadoAtomico: string;
  readonly disponivelAtomico: string;
}): ResumoOrcamentoUi {
  const teto = parseAtomicoSeguro(params.tetoAtomico);
  const gasto = parseAtomicoSeguro(params.gastoAtomico);
  const reservado = parseAtomicoSeguro(params.reservadoAtomico);
  const disponivel = parseAtomicoSeguro(params.disponivelAtomico);

  const tetoUsdc = formatarUsdcDeAtomico(teto.toString());
  const gastoUsdc = formatarUsdcDeAtomico(gasto.toString());
  const reservadoUsdc = formatarUsdcDeAtomico(reservado.toString());
  const disponivelUsdc = formatarUsdcDeAtomico(disponivel.toString());

  if (teto === 0n) {
    return {
      tetoUsdc,
      gastoUsdc,
      reservadoUsdc,
      disponivelUsdc,
      pctGasto: 0,
      pctReservado: 0,
      pctDisponivel: 0,
      estado: 'DESATIVADO',
      rotuloEstado: 'Compras desativadas (teto 0 USDC)',
    };
  }

  const pctGasto = Math.min(100, Number((gasto * 1000n) / teto) / 10);
  const pctReservado = Math.min(100 - pctGasto, Number((reservado * 1000n) / teto) / 10);
  const pctDisponivel = Math.max(0, Number((100 - pctGasto - pctReservado).toFixed(1)));

  let estado: EstadoOrcamento = 'DISPONIVEL';
  let rotuloEstado = 'Saldo disponível';

  if (disponivel === 0n && reservado === 0n) {
    estado = 'ESGOTADO';
    rotuloEstado = 'Teto atingido';
  } else if (pctGasto + pctReservado >= 80) {
    estado = 'LIMITE_PROXIMO';
    rotuloEstado = 'Próximo do limite';
  }

  return {
    tetoUsdc,
    gastoUsdc,
    reservadoUsdc,
    disponivelUsdc,
    pctGasto,
    pctReservado,
    pctDisponivel,
    estado,
    rotuloEstado,
  };
}
