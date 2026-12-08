import { CUPONS } from '../dados/cupons.js';
import { PRODUTOS_POR_SKU } from '../dados/produtos.js';
import type { CupomPublicoResp, LojaCuponsAplicaveisResp } from '../schemas.js';
import type { Cupom, ItemCarrinho, LojaId, PerfilCliente, Sku } from '../tipos.js';

function dataHojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface OpcoesCuponsPublicos {
  sku?: Sku | undefined;
  loja?: LojaId | undefined;
  dataRef?: string | undefined;
}

/** Lista os cupons públicos disponíveis no agregador, respeitando validade e elegibilidade do SKU. */
export function cuponsPublicos(opcoes: OpcoesCuponsPublicos = {}): CupomPublicoResp[] {
  const { sku, loja, dataRef = dataHojeIso() } = opcoes;

  if (sku && !PRODUTOS_POR_SKU[sku].elegivelCupom) {
    return [];
  }

  return CUPONS.filter(
    (cupom) => cupom.publico && cupom.validoAte >= dataRef && (!loja || cupom.loja === loja),
  ).map((cupom) => ({
    codigo: cupom.codigo,
    loja: cupom.loja,
    tipo: cupom.tipo,
    valor: cupom.valor,
    regras: cupom.regras,
    validoAte: cupom.validoAte,
  }));
}

/** Soma o subtotal bruto em centavos dos itens na loja informada. */
export function calcularSubtotalCentavos(loja: LojaId, itens: readonly ItemCarrinho[]): number {
  return itens.reduce((total, item) => {
    const precoUnitario = PRODUTOS_POR_SKU[item.sku].precosCentavos[loja];
    return total + precoUnitario * item.quantidade;
  }, 0);
}

function calcularDescontoCupom(cupom: Cupom, subtotalElegivelCentavos: number): number {
  const bruto =
    cupom.tipo === 'percentual'
      ? Math.floor((subtotalElegivelCentavos * cupom.valor) / 100)
      : Math.min(cupom.valor, subtotalElegivelCentavos);

  return cupom.descontoMaximoCentavos !== null
    ? Math.min(bruto, cupom.descontoMaximoCentavos)
    : bruto;
}

export interface OpcoesMelhorCupom {
  loja: LojaId;
  itens: readonly ItemCarrinho[];
  perfil: PerfilCliente;
  dataRef?: string | undefined;
  consultadoEm?: string | undefined;
}

/** Escolhe o melhor cupom aplicável ao carrinho e perfil do cliente na loja informada. */
export function melhorCupom(opcoes: OpcoesMelhorCupom): LojaCuponsAplicaveisResp {
  const {
    loja,
    itens,
    perfil,
    dataRef = dataHojeIso(),
    consultadoEm = new Date().toISOString(),
  } = opcoes;

  const subtotalCentavos = calcularSubtotalCentavos(loja, itens);
  const subtotalElegivelCentavos = itens.reduce((total, item) => {
    const produto = PRODUTOS_POR_SKU[item.sku];
    if (!produto.elegivelCupom) {
      return total;
    }
    return total + produto.precosCentavos[loja] * item.quantidade;
  }, 0);

  if (subtotalElegivelCentavos === 0) {
    return {
      loja,
      cupom: null,
      subtotalCentavos,
      subtotalComDescontoCentavos: subtotalCentavos,
      consultadoEm,
    };
  }

  let melhor: { codigo: string; descontoCentavos: number } | null = null;

  for (const cupom of CUPONS) {
    if (cupom.loja !== loja || cupom.validoAte < dataRef) {
      continue;
    }
    if (cupom.primeiraCompra && !perfil.primeiraCompraEm.includes(loja)) {
      continue;
    }
    if (subtotalElegivelCentavos < cupom.minimoSubtotalCentavos) {
      continue;
    }

    const descontoCentavos = calcularDescontoCupom(cupom, subtotalElegivelCentavos);
    if (descontoCentavos > 0 && (!melhor || descontoCentavos > melhor.descontoCentavos)) {
      melhor = { codigo: cupom.codigo, descontoCentavos };
    }
  }

  return {
    loja,
    cupom: melhor,
    subtotalCentavos,
    subtotalComDescontoCentavos: subtotalCentavos - (melhor?.descontoCentavos ?? 0),
    consultadoEm,
  };
}
