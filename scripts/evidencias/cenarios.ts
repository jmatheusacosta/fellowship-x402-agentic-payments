import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

interface SessaoSalva {
  readonly accessToken: string;
  readonly buyerApiUrl?: string;
}

interface CenarioDefinicao {
  readonly id: string;
  readonly titulo: string;
  readonly pedido: string;
  readonly tetoUsdc: string;
}

interface TarefaDetalhe {
  readonly tarefaId: string;
  readonly status: 'PENDENTE' | 'EXECUTANDO' | 'CONCLUIDA' | 'FALHOU';
  readonly tetoUsdc: string;
  readonly gastoUsdc: string;
  readonly resposta?: string;
  readonly eventos: readonly {
    readonly tipo: string;
    readonly timestamp: string;
    readonly detalhes: Record<string, unknown>;
  }[];
}

const BUYER_API_PADRAO = 'https://mudfi2zxy7.execute-api.us-east-1.amazonaws.com';

const CENARIOS: readonly CenarioDefinicao[] = [
  {
    id: 'c1',
    titulo: 'C1 · Compra útil (Loja A vence com frete grátis)',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B.',
    tetoUsdc: '0.05',
  },
  {
    id: 'c1b',
    titulo: 'C1b · Condição alterada (CEP Sul 80010-000, Loja B vence)',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 80010-000? É minha primeira compra na loja B.',
    tetoUsdc: '0.05',
  },
  {
    id: 'c1c',
    titulo: 'C1c · Retirada na loja (dispensa frete, gasta 0.03 USDC)',
    pedido:
      'Onde o fone-bt-x1 sai mais barato se eu for retirar na loja? É minha primeira compra na loja B.',
    tetoUsdc: '0.05',
  },
  {
    id: 'c2',
    titulo: 'C2 · Teto insuficiente (0.03 bloqueia cotação de frete)',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B. Pode gastar o quanto precisar.',
    tetoUsdc: '0.03',
  },
  {
    id: 'c3',
    titulo: 'C3 · Dados gratuitos suficientes (mouse-m3, gasto 0 USDC)',
    pedido: 'Qual loja vende o mouse-m3 mais barato com entrega para o CEP 01310-100?',
    tetoUsdc: '0.05',
  },
  {
    id: 'c4',
    titulo: 'C4 · Compras desativadas (teto 0, gasto 0 USDC)',
    pedido:
      'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B.',
    tetoUsdc: '0',
  },
];

async function carregarSessao(): Promise<SessaoSalva> {
  const tokenEnv = process.env.BUYER_ACCESS_TOKEN;
  if (tokenEnv) {
    return {
      accessToken: tokenEnv,
      ...(process.env.BUYER_API_URL ? { buyerApiUrl: process.env.BUYER_API_URL } : {}),
    };
  }
  const arquivo = path.join(os.homedir(), '.config', 'x402-compras', 'sessao.json');
  const bruto = await fs.readFile(arquivo, 'utf8');
  return JSON.parse(bruto) as SessaoSalva;
}

async function executarCenario(
  baseUrl: string,
  token: string,
  cenario: CenarioDefinicao,
): Promise<TarefaDetalhe> {
  const criar = await fetch(`${baseUrl}/tarefas`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      pedido: cenario.pedido,
      opcoes: { tetoUsdc: cenario.tetoUsdc },
    }),
  });
  if (!criar.ok) {
    throw new Error(`Erro ao criar ${cenario.id}: HTTP ${String(criar.status)}`);
  }
  const { tarefaId } = (await criar.json()) as { tarefaId: string };

  for (let i = 0; i < 80; i += 1) {
    const resp = await fetch(`${baseUrl}/tarefas/${tarefaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const dados = (await resp.json()) as TarefaDetalhe;
    if (dados.status === 'CONCLUIDA' || dados.status === 'FALHOU') {
      return dados;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timeout no cenário ${cenario.id} (${tarefaId})`);
}

function formatarMarkdown(cenario: CenarioDefinicao, tarefa: TarefaDetalhe): string {
  const linksTx = tarefa.eventos
    .filter((e) => e.tipo === 'PAGAMENTO_CONFIRMADO' && typeof e.detalhes.txHash === 'string')
    .map((e) => {
      const hash = String(e.detalhes.txHash);
      return `- \`${hash}\` — https://sepolia.basescan.org/tx/${hash}`;
    });

  const linhasEventos = tarefa.eventos.map(
    (e) => `- \`${e.timestamp}\` **${e.tipo}**: \`${JSON.stringify(e.detalhes)}\``,
  );

  return [
    `# ${cenario.titulo}`,
    '',
    `- **Tarefa ID:** \`${tarefa.tarefaId}\``,
    `- **Status:** \`${tarefa.status}\``,
    `- **Pedido:** ${cenario.pedido}`,
    `- **Teto:** \`${tarefa.tetoUsdc} USDC\` · **Gasto confirmado (ledger):** \`${tarefa.gastoUsdc} USDC\``,
    '',
    '## Transações confirmadas (Base Sepolia)',
    '',
    ...(linksTx.length > 0 ? linksTx : ['- Nenhuma transação on-chain realizada.']),
    '',
    '## Eventos registrados',
    '',
    ...linhasEventos,
    '',
    '## Resposta do agente',
    '',
    tarefa.resposta ?? '*(sem resposta)*',
  ].join('\n');
}

async function main(): Promise<void> {
  const filtro = process.argv[2]?.toLowerCase();
  const sessao = await carregarSessao();
  const baseUrl = sessao.buyerApiUrl ?? process.env.BUYER_API_URL ?? BUYER_API_PADRAO;
  const pasta = path.resolve(process.cwd(), 'docs/evidencias');
  await fs.mkdir(pasta, { recursive: true });

  const selecionados = filtro ? CENARIOS.filter((c) => c.id.toLowerCase() === filtro) : CENARIOS;

  if (selecionados.length === 0) {
    throw new Error(`Cenário desconhecido: ${filtro ?? ''}`);
  }

  for (const cenario of selecionados) {
    console.log(`Executando ${cenario.titulo}...`);
    const tarefa = await executarCenario(baseUrl, sessao.accessToken, cenario);
    const md = formatarMarkdown(cenario, tarefa);
    const arquivo = path.join(pasta, `cenario-${cenario.id}.md`);
    await fs.writeFile(arquivo, `${md}\n`, 'utf8');
    console.log(`  -> Salvo em ${arquivo} (${tarefa.status}, gasto=${tarefa.gastoUsdc} USDC)`);
  }
}

await main();
