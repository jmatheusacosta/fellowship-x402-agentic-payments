interface RequisicaoOferta {
  rota: string;
  metodo: 'GET' | 'POST';
  caminho: string;
  corpo?: unknown;
}

const REQUISICOES: readonly RequisicaoOferta[] = [
  {
    rota: 'GET /agregador/cupons',
    metodo: 'GET',
    caminho: '/agregador/cupons?sku=fone-bt-x1',
  },
  {
    rota: 'POST /loja/cupons/aplicaveis',
    metodo: 'POST',
    caminho: '/loja/cupons/aplicaveis',
    corpo: {
      loja: 'loja-b',
      itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
      perfil: { primeiraCompraEm: ['loja-b'] },
    },
  },
  {
    rota: 'POST /entregas/cotacoes',
    metodo: 'POST',
    caminho: '/entregas/cotacoes',
    corpo: {
      cep: '01310100',
      ofertas: [
        { loja: 'loja-a', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
        { loja: 'loja-b', itens: [{ sku: 'fone-bt-x1', quantidade: 1 }] },
      ],
    },
  },
];

async function main(): Promise<void> {
  const baseUrl = (process.argv[2] ?? 'http://localhost:4021').replace(/\/+$/, '');
  const resultados: unknown[] = [];

  for (const item of REQUISICOES) {
    const res = await fetch(`${baseUrl}${item.caminho}`, {
      method: item.metodo,
      headers: item.corpo ? { 'Content-Type': 'application/json' } : {},
      ...(item.corpo ? { body: JSON.stringify(item.corpo) } : {}),
    });

    const cabecalho = res.headers.get('payment-required');
    const oferta: unknown = cabecalho
      ? JSON.parse(Buffer.from(cabecalho, 'base64').toString('utf8'))
      : null;

    resultados.push({
      rota: item.rota,
      status: res.status,
      oferta,
    });
  }

  console.log(JSON.stringify(resultados, null, 2));
}

await main();
