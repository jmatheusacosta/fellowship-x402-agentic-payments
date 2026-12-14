import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

interface SessaoSalva {
  readonly accessToken: string;
  readonly buyerApiUrl?: string;
}

const BUYER_API_PADRAO = 'https://mudfi2zxy7.execute-api.us-east-1.amazonaws.com';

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

async function main(): Promise<void> {
  const sessao = await carregarSessao();
  const baseUrl = sessao.buyerApiUrl ?? process.env.BUYER_API_URL ?? BUYER_API_PADRAO;

  const listAntesResp = await fetch(`${baseUrl}/tarefas`, {
    headers: { Authorization: `Bearer ${sessao.accessToken}` },
  });
  if (!listAntesResp.ok) {
    throw new Error(`Falha ao listar tarefas iniciais (HTTP ${String(listAntesResp.status)})`);
  }
  const antesBody = (await listAntesResp.json()) as { tarefas: unknown[] };
  const contagemAntes = antesBody.tarefas.length;

  // 1) POST /tarefas SEM token -> deve retornar 401
  const semTokenResp = await fetch(`${baseUrl}/tarefas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pedido: 'Teste 401 sem token' }),
  });

  // 2) Confere que nenhuma tarefa foi criada no banco
  const listDepoisResp = await fetch(`${baseUrl}/tarefas`, {
    headers: { Authorization: `Bearer ${sessao.accessToken}` },
  });
  const depoisBody = (await listDepoisResp.json()) as { tarefas: unknown[] };
  const contagemDepois = depoisBody.tarefas.length;

  // 3) POST /tarefas COM token válido -> deve retornar 202
  const comTokenResp = await fetch(`${baseUrl}/tarefas`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sessao.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      pedido: 'Qual loja vende o mouse-m3 mais barato para o CEP 01310-100?',
      opcoes: { tetoUsdc: '0' },
    }),
  });
  const criadaBody = (await comTokenResp.json()) as { tarefaId?: string; status?: string };

  const relatorio = [
    '# Evidência · Teste de Acesso (401 sem token)',
    '',
    `- **Endpoint testado:** \`${baseUrl}/tarefas\``,
    `- **Data (UTC):** ${new Date().toISOString()}`,
    '',
    '## Resultados observados',
    '',
    `1. \`GET /tarefas\` (com token válido) antes: **${String(contagemAntes)}** tarefas`,
    `2. \`POST /tarefas\` **sem token**: HTTP **${String(semTokenResp.status)}** (esperado: \`401\`)`,
    `3. \`GET /tarefas\` (com token válido) após tentativa sem token: **${String(contagemDepois)}** tarefas (inalterado)`,
    `4. \`POST /tarefas\` **com token válido** (teto \`0\`): HTTP **${String(comTokenResp.status)}** (\`tarefaId=${criadaBody.tarefaId ?? 'n/a'}\`, \`status=${criadaBody.status ?? 'n/a'}\`)`,
    '',
    '> Todos os tokens JWT e cabeçalhos `Authorization` foram omitidos intencionalmente.',
  ].join('\n');

  const destino = path.resolve(process.cwd(), 'docs/evidencias/acesso-401.md');
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, `${relatorio}\n`, 'utf8');

  console.log(relatorio);
  if (
    semTokenResp.status !== 401 ||
    contagemAntes !== contagemDepois ||
    comTokenResp.status !== 202
  ) {
    process.exitCode = 1;
  }
}

await main();
