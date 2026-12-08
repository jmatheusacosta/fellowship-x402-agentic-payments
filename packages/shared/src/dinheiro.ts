const FORMATADOR_BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export const USDC_CASAS_DECIMAIS = 6;
const FATOR_USDC = 10n ** BigInt(USDC_CASAS_DECIMAIS);
const REGEX_USDC = /^\d+(?:\.\d{1,6})?$/;

/** Valida que um valor em centavos é um inteiro finito não negativo. */
export function validarCentavos(centavos: number): number {
  if (!Number.isInteger(centavos) || centavos < 0) {
    throw new RangeError(`Valor em centavos inválido: ${String(centavos)}`);
  }
  return centavos;
}

/** Formata um valor inteiro em centavos para moeda brasileira (ex.: `R$ 200,00`). */
export function formatarBRL(centavos: number): string {
  validarCentavos(centavos);
  return FORMATADOR_BRL.format(centavos / 100).replace(/\u00A0/g, ' ');
}

/** Converte uma string decimal de USDC (até 6 casas) para unidades atômicas (`bigint`). */
export function usdcParaAtomico(valor: string): bigint {
  if (!REGEX_USDC.test(valor)) {
    throw new RangeError(`Valor USDC inválido: "${valor}"`);
  }
  const [inteiro = '0', fracao = ''] = valor.split('.');
  const fracaoPadronizada = fracao.padEnd(USDC_CASAS_DECIMAIS, '0');
  return BigInt(inteiro) * FATOR_USDC + BigInt(fracaoPadronizada);
}

/** Converte unidades atômicas (`bigint`) de USDC para string decimal sem zeros supérfluos. */
export function atomicoParaUsdc(atomico: bigint): string {
  if (atomico < 0n) {
    throw new RangeError(`Valor atômico de USDC não pode ser negativo: ${atomico.toString()}`);
  }
  const inteiro = atomico / FATOR_USDC;
  const resto = atomico % FATOR_USDC;
  if (resto === 0n) {
    return inteiro.toString();
  }
  const fracao = resto.toString().padStart(USDC_CASAS_DECIMAIS, '0').replace(/0+$/, '');
  return `${inteiro.toString()}.${fracao}`;
}
