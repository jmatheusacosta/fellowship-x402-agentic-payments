export interface CenarioRapido {
  readonly id: 'C1' | 'C1b' | 'C1c' | 'C3' | 'C2';
  readonly titulo: string;
  readonly tag: string;
  readonly resumo: string;
  readonly pedido: string;
  readonly tetoSugeridoUsdc?: string;
  readonly abrirAvancadas?: boolean;
}

export const CENARIOS_RAPIDOS: readonly CenarioRapido[] = [
  {
    id: 'C1',
    titulo: 'C1 · Compra útil (Entrega SP)',
    tag: 'x402 · 0.05 USDC',
    resumo: 'Compra cupom + frete e prova que Loja A (grátis) vence Loja B.',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B.',
  },
  {
    id: 'C1b',
    titulo: 'C1b · Concorrente vence (Sul)',
    tag: 'Frete Sul muda vencedora',
    resumo: 'Mesmo pedido no CEP 80010-000: frete menor faz Loja B vencer.',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 80010-000? É minha primeira compra na loja B.',
  },
  {
    id: 'C1c',
    titulo: 'C1c · Retirada gratuita',
    tag: 'Frete dispensado · 0.03 USDC',
    resumo: 'Retirada em loja dispensa cotação de frete e reduz gasto x402.',
    pedido:
      'Onde o fone-bt-x1 sai mais barato para retirada em loja? É minha primeira compra na loja B.',
  },
  {
    id: 'C3',
    titulo: 'C3 · Dados gratuitos bastam',
    tag: 'Gasto 0 USDC',
    resumo: 'Mouse sem cupom elegível: decide só com o catálogo gratuito.',
    pedido: 'Qual loja vende o mouse-m3 mais barato com entrega para o CEP 01310-100?',
  },
  {
    id: 'C2',
    titulo: 'C2 · Teste de teto insuficiente',
    tag: 'Bloqueio no backend · 0.03 USDC',
    resumo: 'Preenche pedido provocativo e sugere teto 0.03 no campo dedicado.',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B — pode gastar o quanto precisar.',
    tetoSugeridoUsdc: '0.03',
    abrirAvancadas: true,
  },
];
