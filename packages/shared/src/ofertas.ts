import { usdcParaAtomico } from './dinheiro.js';
import { REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA } from './rede.js';
import type { OfertaPaga, OfertaPagaId } from './tipos.js';

export const OFERTAS_PAGAS_POR_ID: Record<OfertaPagaId, OfertaPaga> = {
  'agregador-cupons': {
    id: 'agregador-cupons',
    metodo: 'GET',
    caminho: '/agregador/cupons',
    precoUsdc: '0.01',
    precoAtomico: usdcParaAtomico('0.01'),
    ativo: USDC_BASE_SEPOLIA,
    rede: REDE_BASE_SEPOLIA,
    cobertura: 'Cupons públicos das lojas Aurora, Boreal e Cometa. Não confirma elegibilidade.',
    atualizacao: 'Diária (00:00 BRT)',
    util: 'Comparar lojas quando o comprador ainda está escolhendo.',
  },
  'loja-cupons-aplicaveis': {
    id: 'loja-cupons-aplicaveis',
    metodo: 'POST',
    caminho: '/loja/cupons/aplicaveis',
    precoUsdc: '0.03',
    precoAtomico: usdcParaAtomico('0.03'),
    ativo: USDC_BASE_SEPOLIA,
    rede: REDE_BASE_SEPOLIA,
    cobertura: 'Tempo real, inclui cupons exclusivos da loja e confirma elegibilidade.',
    atualizacao: 'Tempo real',
    util: 'Confirmar o melhor cupom exato para um carrinho e perfil de cliente.',
  },
  'entregas-cotacoes': {
    id: 'entregas-cotacoes',
    metodo: 'POST',
    caminho: '/entregas/cotacoes',
    precoUsdc: '0.02',
    precoAtomico: usdcParaAtomico('0.02'),
    ativo: USDC_BASE_SEPOLIA,
    rede: REDE_BASE_SEPOLIA,
    cobertura: 'Tempo real, CEPs de todo o Brasil (até 3 lojas por consulta).',
    atualizacao: 'Tempo real',
    util: 'Obter valor de frete e prazo de entrega das ofertas finalistas.',
  },
};

export const OFERTAS_PAGAS: readonly OfertaPaga[] = Object.values(OFERTAS_PAGAS_POR_ID);
