import { LOJAS } from '../dados/lojas.js';
import { PRODUTOS, PRODUTOS_POR_SKU } from '../dados/produtos.js';
import type { ProdutoCatalogo } from '../schemas.js';
import type { Sku } from '../tipos.js';
import { freteGratisCatalogo } from './regiao.js';

export interface OpcoesCatalogo {
  sku?: Sku | undefined;
  cep?: string | undefined;
  atualizadoEm?: string | undefined;
}

/** Monta as ofertas públicas gratuitas de catálogo por SKU e CEP opcional. */
export function montarCatalogo(opcoes: OpcoesCatalogo = {}): ProdutoCatalogo[] {
  const { sku, cep, atualizadoEm = new Date().toISOString() } = opcoes;
  const lista = sku ? [PRODUTOS_POR_SKU[sku]] : PRODUTOS;

  return lista.map((produto) => ({
    sku: produto.sku,
    nome: produto.nome,
    elegivelCupom: produto.elegivelCupom,
    ofertas: LOJAS.map((loja) => ({
      loja: loja.id,
      precoCentavos: produto.precosCentavos[loja.id],
      freteGratis: freteGratisCatalogo(loja.id, cep),
      retiradaDisponivel: loja.retiradaDisponivel,
    })),
    atualizadoEm,
  }));
}
