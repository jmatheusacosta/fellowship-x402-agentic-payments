import type { REDE_BASE_SEPOLIA } from './rede.js';

export const LOJA_IDS = ['loja-a', 'loja-b', 'loja-c'] as const;
export type LojaId = (typeof LOJA_IDS)[number];

export const SKUS = [
  'fone-bt-x1',
  'teclado-mec-k2',
  'mouse-m3',
  'smartwatch-s4',
  'caixa-som-c5',
] as const;
export type Sku = (typeof SKUS)[number];

export const REGIOES = ['SP', 'Sudeste', 'N/NE/CO', 'Sul'] as const;
export type Regiao = (typeof REGIOES)[number];

export type Modalidade = 'entrega' | 'retirada';

export type OfertaPagaId = 'agregador-cupons' | 'loja-cupons-aplicaveis' | 'entregas-cotacoes';

export interface ItemCarrinho {
  sku: Sku;
  quantidade: number;
}

export interface PerfilCliente {
  primeiraCompraEm: LojaId[];
}

export interface Loja {
  id: LojaId;
  nome: string;
  observacao: string;
  retiradaDisponivel: boolean;
}

export interface Produto {
  sku: Sku;
  nome: string;
  elegivelCupom: boolean;
  precosCentavos: Record<LojaId, number>;
}

export interface Cupom {
  codigo: string;
  loja: LojaId;
  tipo: 'percentual' | 'fixo';
  valor: number;
  primeiraCompra: boolean;
  minimoSubtotalCentavos: number;
  descontoMaximoCentavos: number | null;
  publico: boolean;
  validoAte: string;
  regras: string;
}

export interface FreteRegiao {
  freteCentavos: number;
  prazoDiasUteis: number;
}

export interface OfertaPaga {
  id: OfertaPagaId;
  metodo: 'GET' | 'POST';
  caminho: string;
  precoUsdc: string;
  precoAtomico: bigint;
  ativo: `0x${string}`;
  rede: typeof REDE_BASE_SEPOLIA;
  cobertura: string;
  atualizacao: string;
  util: string;
}
