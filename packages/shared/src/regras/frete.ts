import { TABELA_FRETES } from '../dados/fretes.js';
import { CepSchema, type EntregasCotacoesResp } from '../schemas.js';
import type { ItemCarrinho, LojaId } from '../tipos.js';
import { regiaoDoCep } from './regiao.js';

export interface OfertaFreteEntrada {
  loja: LojaId;
  itens: readonly ItemCarrinho[];
}

/** Calcula as cotações de frete e prazo por loja para o CEP informado. */
export function cotarFrete(
  cep: string,
  ofertas: readonly OfertaFreteEntrada[],
): EntregasCotacoesResp {
  const cepNormalizado = CepSchema.parse(cep);
  const regiao = regiaoDoCep(cepNormalizado);

  return {
    cep: cepNormalizado,
    regiao,
    cotacoes: ofertas.map((oferta) => ({
      loja: oferta.loja,
      ...TABELA_FRETES[oferta.loja][regiao],
    })),
  };
}
