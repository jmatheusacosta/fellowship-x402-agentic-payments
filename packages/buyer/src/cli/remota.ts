import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
} from '@aws-sdk/client-cognito-identity-provider';

export interface ConfigCliRemota {
  readonly regiao: string;
  readonly buyerApiUrl: string;
  readonly userPoolClientId: string;
}

export interface SessaoCache {
  readonly email: string;
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiraEmMs: number;
  readonly buyerApiUrl: string;
  readonly userPoolClientId: string;
}

export type ComandoRemoto =
  | { readonly tipo: 'login'; readonly email: string; readonly config: ConfigCliRemota }
  | {
      readonly tipo: 'executar';
      readonly pedido: string;
      readonly tetoUsdc: string;
      readonly config: ConfigCliRemota;
    }
  | { readonly tipo: 'tarefa'; readonly tarefaId: string; readonly config: ConfigCliRemota };

const CONFIG_PADRAO: ConfigCliRemota = {
  regiao: 'us-east-1',
  buyerApiUrl: 'https://mudfi2zxy7.execute-api.us-east-1.amazonaws.com',
  userPoolClientId: 'rgh3lf6kjlv5q1h4sgt0gcvn1',
};

function lerValorFlag(args: readonly string[], nome: string): string | undefined {
  const idx = args.indexOf(nome);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

function limparBarraFinal(url: string): string {
  let limpa = url;
  while (limpa.endsWith('/')) {
    limpa = limpa.slice(0, -1);
  }
  return limpa;
}

export function caminhoCacheSessao(homeDir = os.homedir()): string {
  return path.join(homeDir, '.config', 'x402-compras', 'sessao.json');
}

export async function carregarConfigLocal(
  arquivoLocal = path.resolve(process.cwd(), 'config/local.config.json'),
): Promise<Partial<ConfigCliRemota>> {
  try {
    const bruto = await fs.readFile(arquivoLocal, 'utf8');
    const json = JSON.parse(bruto) as Record<string, unknown>;
    return {
      ...(typeof json.AWS_REGION === 'string' ? { regiao: json.AWS_REGION } : {}),
      ...(typeof json.BUYER_API_URL === 'string' ? { buyerApiUrl: json.BUYER_API_URL } : {}),
      ...(typeof json.COGNITO_CLIENT_ID === 'string'
        ? { userPoolClientId: json.COGNITO_CLIENT_ID }
        : {}),
    };
  } catch {
    return {};
  }
}

export function parsearArgsRemota(
  argv: readonly string[],
  configArquivo: Partial<ConfigCliRemota> = {},
): ComandoRemoto {
  if (argv.includes('--password') || argv.includes('--senha')) {
    throw new Error('Por segurança, a senha nunca deve ser passada como argumento; use o prompt.');
  }

  const sub = argv[0];
  const resto = argv.slice(1);
  const config: ConfigCliRemota = {
    regiao: lerValorFlag(resto, '--region') ?? configArquivo.regiao ?? CONFIG_PADRAO.regiao,
    buyerApiUrl: limparBarraFinal(
      lerValorFlag(resto, '--buyer-api-url') ??
        process.env.BUYER_API_URL ??
        configArquivo.buyerApiUrl ??
        CONFIG_PADRAO.buyerApiUrl,
    ),
    userPoolClientId:
      lerValorFlag(resto, '--client-id') ??
      process.env.COGNITO_CLIENT_ID ??
      configArquivo.userPoolClientId ??
      CONFIG_PADRAO.userPoolClientId,
  };

  if (sub === 'login') {
    const email = lerValorFlag(resto, '--email');
    if (!email) {
      throw new Error('Uso: npm run agente -- login --email <seu-email>');
    }
    return { tipo: 'login', email, config };
  }

  if (sub === 'executar') {
    const tetoUsdc = lerValorFlag(resto, '--teto') ?? '0.05';
    const flagsComValor = new Set(['--teto', '--buyer-api-url', '--client-id', '--region']);
    const partes = resto.filter((arg, idx) => {
      const anterior = idx > 0 ? resto[idx - 1] : undefined;
      return !arg.startsWith('--') && !(anterior && flagsComValor.has(anterior));
    });
    const pedido = partes.join(' ').trim();
    if (!pedido) {
      throw new Error('Uso: npm run agente -- executar [--teto 0.05] "<pedido>"');
    }
    return { tipo: 'executar', pedido, tetoUsdc, config };
  }

  if (sub === 'tarefa') {
    const flagsComValor = new Set(['--buyer-api-url', '--client-id', '--region']);
    const tarefaId = resto.find((arg, idx) => {
      const anterior = idx > 0 ? resto[idx - 1] : undefined;
      return !arg.startsWith('--') && !(anterior && flagsComValor.has(anterior));
    });
    if (!tarefaId) {
      throw new Error('Uso: npm run agente -- tarefa <tarefaId>');
    }
    return { tipo: 'tarefa', tarefaId, config };
  }

  throw new Error(
    'Subcomandos disponíveis:\n' +
      '  login --email <email>\n' +
      '  executar [--teto 0.05] "<pedido>"\n' +
      '  tarefa <tarefaId>',
  );
}

/** Lê uma senha do terminal sem ecoar os caracteres na tela. */
export function lerSenhaSemEco(pergunta: string): Promise<string> {
  return new Promise((resolve, reject) => {
    process.stdout.write(pergunta);
    const stdin = process.stdin;
    const eraRaw = stdin.isRaw;
    if (stdin.isTTY) {
      stdin.setRawMode(true);
    }
    stdin.resume();
    stdin.setEncoding('utf8');

    let senha = '';
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.removeListener('data', onData);
          if (stdin.isTTY) {
            stdin.setRawMode(eraRaw);
          }
          stdin.pause();
          process.stdout.write('\n');
          resolve(senha);
          return;
        }
        if (ch === '\u0003') {
          stdin.removeListener('data', onData);
          if (stdin.isTTY) {
            stdin.setRawMode(eraRaw);
          }
          stdin.pause();
          reject(new Error('Operação cancelada pelo usuário'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          senha = senha.slice(0, -1);
        } else {
          senha += ch;
        }
      }
    };

    stdin.on('data', onData);
  });
}

export interface DependenciasExecucaoRemota {
  readonly cognito: CognitoIdentityProviderClient;
  readonly lerSenha: (pergunta: string) => Promise<string>;
  readonly fetchImpl: typeof fetch;
  readonly arquivoSessao: string;
  readonly aguardarMs: (ms: number) => Promise<void>;
  readonly log: (msg: string) => void;
}

async function salvarSessao(arquivo: string, sessao: SessaoCache): Promise<void> {
  await fs.mkdir(path.dirname(arquivo), { recursive: true, mode: 0o700 });
  await fs.writeFile(arquivo, JSON.stringify(sessao, null, 2), { encoding: 'utf8', mode: 0o600 });
}

async function lerSessao(arquivo: string): Promise<SessaoCache> {
  const bruto = await fs.readFile(arquivo, 'utf8');
  return JSON.parse(bruto) as SessaoCache;
}

export interface RespostaTarefaApi {
  readonly tarefaId: string;
  readonly status: 'PENDENTE' | 'EXECUTANDO' | 'CONCLUIDA' | 'FALHOU';
  readonly tetoUsdc: string;
  readonly gastoUsdc: string;
  readonly resposta?: string;
  readonly eventos?: readonly {
    readonly tipo: string;
    readonly timestamp: string;
    readonly detalhes: Record<string, unknown>;
  }[];
}

export async function executarComandoRemoto(
  cmd: ComandoRemoto,
  deps: DependenciasExecucaoRemota,
): Promise<void> {
  if (cmd.tipo === 'login') {
    const senha = await deps.lerSenha(`Senha para ${cmd.email}: `);
    const authResp = await deps.cognito.send(
      new InitiateAuthCommand({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: cmd.config.userPoolClientId,
        AuthParameters: {
          USERNAME: cmd.email,
          PASSWORD: senha,
        },
      }),
    );

    let result = authResp.AuthenticationResult;
    if (authResp.ChallengeName === 'NEW_PASSWORD_REQUIRED' && authResp.Session) {
      const novaSenha = await deps.lerSenha('Nova senha obrigatória (mín. 12 caracteres): ');
      const challengeResp = await deps.cognito.send(
        new RespondToAuthChallengeCommand({
          ChallengeName: 'NEW_PASSWORD_REQUIRED',
          ClientId: cmd.config.userPoolClientId,
          Session: authResp.Session,
          ChallengeResponses: {
            USERNAME: cmd.email,
            NEW_PASSWORD: novaSenha,
          },
        }),
      );
      result = challengeResp.AuthenticationResult;
    }

    if (!result?.AccessToken) {
      throw new Error('Cognito não retornou AccessToken válido');
    }

    const expiresInSec = result.ExpiresIn ?? 3600;
    await salvarSessao(deps.arquivoSessao, {
      email: cmd.email,
      accessToken: result.AccessToken,
      ...(result.RefreshToken ? { refreshToken: result.RefreshToken } : {}),
      expiraEmMs: Date.now() + expiresInSec * 1000,
      buyerApiUrl: cmd.config.buyerApiUrl,
      userPoolClientId: cmd.config.userPoolClientId,
    });
    deps.log(`Login concluído. Sessão salva em ${deps.arquivoSessao}`);
    return;
  }

  const sessao = await lerSessao(deps.arquivoSessao);
  const headers = {
    Authorization: `Bearer ${sessao.accessToken}`,
    'Content-Type': 'application/json',
  };

  if (cmd.tipo === 'tarefa') {
    const resp = await deps.fetchImpl(`${cmd.config.buyerApiUrl}/tarefas/${cmd.tarefaId}`, {
      headers: { Authorization: headers.Authorization },
    });
    if (!resp.ok) {
      throw new Error(`Falha ao consultar tarefa (HTTP ${String(resp.status)})`);
    }
    const dados = (await resp.json()) as RespostaTarefaApi;
    deps.log(JSON.stringify(dados, null, 2));
    return;
  }

  const criarResp = await deps.fetchImpl(`${cmd.config.buyerApiUrl}/tarefas`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      pedido: cmd.pedido,
      opcoes: { tetoUsdc: cmd.tetoUsdc },
    }),
  });

  if (!criarResp.ok) {
    const errBody = await criarResp.text();
    throw new Error(`Falha ao criar tarefa (HTTP ${String(criarResp.status)}): ${errBody}`);
  }

  const criada = (await criarResp.json()) as { tarefaId: string; tetoUsdc: string };
  deps.log(`Tarefa ${criada.tarefaId} criada (teto ${criada.tetoUsdc} USDC). Aguardando...`);

  let eventosImpressos = 0;
  for (let tentativa = 0; tentativa < 80; tentativa += 1) {
    const resp = await deps.fetchImpl(`${cmd.config.buyerApiUrl}/tarefas/${criada.tarefaId}`, {
      headers: { Authorization: headers.Authorization },
    });
    if (!resp.ok) {
      throw new Error(`Erro no polling da tarefa (HTTP ${String(resp.status)})`);
    }
    const dados = (await resp.json()) as RespostaTarefaApi;
    const eventos = dados.eventos ?? [];
    for (let i = eventosImpressos; i < eventos.length; i += 1) {
      const ev = eventos[i];
      if (ev) {
        deps.log(`  [${ev.tipo}] ${JSON.stringify(ev.detalhes)}`);
      }
    }
    eventosImpressos = eventos.length;

    if (dados.status === 'CONCLUIDA' || dados.status === 'FALHOU') {
      deps.log(`\nStatus: ${dados.status} · Gasto: ${dados.gastoUsdc}/${dados.tetoUsdc} USDC`);
      if (dados.resposta) {
        deps.log(`\n${dados.resposta}`);
      }
      return;
    }

    await deps.aguardarMs(1500);
  }

  throw new Error('Timeout aguardando conclusão da tarefa');
}

const ehEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (ehEntrypoint) {
  const cfgArquivo = await carregarConfigLocal();
  const cmd = parsearArgsRemota(process.argv.slice(2), cfgArquivo);
  await executarComandoRemoto(cmd, {
    cognito: new CognitoIdentityProviderClient({ region: cmd.config.regiao }),
    lerSenha: lerSenhaSemEco,
    fetchImpl: fetch,
    arquivoSessao: caminhoCacheSessao(),
    aguardarMs: (ms) => new Promise((r) => setTimeout(r, ms)),
    log: (msg) => {
      console.log(msg);
    },
  });
}
