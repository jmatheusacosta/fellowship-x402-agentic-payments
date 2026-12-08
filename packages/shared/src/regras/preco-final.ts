import type { ItemCarrinho, LojaId, Modalidade, PerfilCliente } from '../tipos.js';
import { melhorCupom } from './cupons.js';
import { cotarFrete } from './frete.js';

export interface ParametrosPrecoFinal {
  loja: LojaId;
  itens: readonly ItemCarrinho[];
  perfil: PerfilCliente;
  modalidade: Modalidade;
  cep?: string | undefined;
  dataRef?: string | undefined;
}

export interface ResultadoPrecoFinal {
  subtotal: number;
  desconto: number;
  frete: number;
  total: number;
  cupom: string | null;
}

/** Oráculo puro de preço final (produto - cupom + frete) para testes e cálculo de KPI. */
export function precoFinalReal(params: ParametrosPrecoFinal): ResultadoPrecoFinal {
  const { loja, itens, perfil, modalidade, cep, dataRef } = params;
  const resultadoCupom = melhorCupom({ loja, itens, perfil, dataRef });

  let frete = 0;
  if (modalidade === 'entrega') {
    if (!cep) {
      throw new Error('CEP é obrigatório para modalidade entrega');
    }
    const cotacao = cotarFrete(cep, [{ loja, itens }]).cotacoes[0];
    frete = cotacao?.freteCentavos ?? 0;
  }

  const subtotal = resultadoCupom.subtotalCentavos;
  const desconto = resultadoCupom.cupom?.descontoCentavos ?? 0;
  const total = subtotal - desconto + frete;

  return {
    subtotal,
    desconto,
    frete,
    total,
    cupom: resultadoCupom.cupom?.codigo ?? null,
  };
}
