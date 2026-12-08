import type { Loja, LojaId } from '../tipos.js';

export const LOJAS_POR_ID: Record<LojaId, Loja> = {
  'loja-a': {
    id: 'loja-a',
    nome: 'Loja Aurora',
    observacao: 'Frete grátis amplo, preços de etiqueta competitivos.',
    retiradaDisponivel: true,
  },
  'loja-b': {
    id: 'loja-b',
    nome: 'Loja Boreal',
    observacao: 'Cupom forte de primeira compra; frete pago (CD no Sul, barato lá).',
    retiradaDisponivel: true,
  },
  'loja-c': {
    id: 'loja-c',
    nome: 'Loja Cometa',
    observacao: 'Cupom privado de primeira compra (não aparece no agregador).',
    retiradaDisponivel: true,
  },
};

export const LOJAS: readonly Loja[] = Object.values(LOJAS_POR_ID);
