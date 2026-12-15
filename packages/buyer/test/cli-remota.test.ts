import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  caminhoCacheSessao,
  carregarConfigLocal,
  executarComandoRemoto,
  lerSenhaSemEco,
  parsearArgsRemota,
} from '../src/cli/remota.js';

const cognitoMock = mockClient(CognitoIdentityProviderClient);

describe('cli/remota', () => {
  afterEach(() => {
    cognitoMock.reset();
  });

  it('faz parsing dos subcomandos login, executar e tarefa e proíbe senha via CLI', () => {
    const login = parsearArgsRemota(['login', '--email', 'u@teste.com']);
    expect(login.tipo).toBe('login');

    const exec = parsearArgsRemota(['executar', '--teto', '0.03', 'Comprar', 'fone']);
    expect(exec).toMatchObject({ tipo: 'executar', tetoUsdc: '0.03', pedido: 'Comprar fone' });

    const tarefa = parsearArgsRemota(['tarefa', 't-123']);
    expect(tarefa).toMatchObject({ tipo: 'tarefa', tarefaId: 't-123' });

    expect(() => parsearArgsRemota(['login', '--email', 'a', '--password', '123'])).toThrow(
      'nunca deve ser passada',
    );
    expect(() => parsearArgsRemota(['login'])).toThrow('Uso:');
    expect(() => parsearArgsRemota(['executar'])).toThrow('Uso:');
    expect(() => parsearArgsRemota(['tarefa'])).toThrow('Uso:');
    expect(() => parsearArgsRemota(['desconhecido'])).toThrow('Subcomandos');
  });

  it('carrega config local quando existe e resolve caminhoCacheSessao', async () => {
    expect(caminhoCacheSessao('/home/u')).toContain('sessao.json');
    expect(await carregarConfigLocal('/nao/existe/config.json')).toEqual({});

    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'x402-cfg-'));
    const arq = path.join(tmp, 'local.config.json');
    await fs.writeFile(
      arq,
      JSON.stringify({
        AWS_REGION: 'us-west-2',
        BUYER_API_URL: 'https://b.test/',
        COGNITO_CLIENT_ID: 'cli-1',
      }),
    );
    const cfg = await carregarConfigLocal(arq);
    expect(cfg).toEqual({
      regiao: 'us-west-2',
      buyerApiUrl: 'https://b.test/',
      userPoolClientId: 'cli-1',
    });
    const parsed = parsearArgsRemota(['executar', 'Pedido'], cfg);
    expect(parsed.config.buyerApiUrl).toBe('https://b.test');
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('trata NEW_PASSWORD_REQUIRED no login e erros HTTP na API remota', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x402-cli-chal-'));
    const arquivoSessao = path.join(tmpDir, 'sessao.json');

    cognitoMock.on(InitiateAuthCommand).resolves({
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      Session: 'sess-tmp',
    });
    cognitoMock.on(RespondToAuthChallengeCommand).resolves({
      AuthenticationResult: {
        AccessToken: 'novo-access',
        ExpiresIn: 3600,
      },
    });

    const deps = {
      cognito: new CognitoIdentityProviderClient({}),
      lerSenha: vi.fn(() => Promise.resolve('NovaSenhaForte!123')),
      fetchImpl: vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response('Erro servidor', { status: 500 })),
      ),
      arquivoSessao,
      aguardarMs: () => Promise.resolve(),
      log: vi.fn(),
    };

    await executarComandoRemoto(parsearArgsRemota(['login', '--email', 'u@teste.com']), deps);
    const salvo = await fs.readFile(arquivoSessao, 'utf8');
    expect(salvo).toContain('novo-access');

    await expect(
      executarComandoRemoto(parsearArgsRemota(['executar', 'Pedido']), deps),
    ).rejects.toThrow('HTTP 500');
    await expect(executarComandoRemoto(parsearArgsRemota(['tarefa', 't-1']), deps)).rejects.toThrow(
      'HTTP 500',
    );

    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('salva apenas tokens no cache ao fazer login (nunca a senha) e executa tarefa com polling', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x402-cli-'));
    const arquivoSessao = path.join(tmpDir, 'sessao.json');

    cognitoMock.on(InitiateAuthCommand).resolves({
      AuthenticationResult: {
        AccessToken: 'access-token-falso',
        RefreshToken: 'refresh-falso',
        ExpiresIn: 3600,
      },
    });

    const logs: string[] = [];
    const depsBase = {
      cognito: new CognitoIdentityProviderClient({}),
      lerSenha: vi.fn(() => Promise.resolve('SenhaSecreta!123')),
      fetchImpl: vi.fn<typeof fetch>(),
      arquivoSessao,
      aguardarMs: () => Promise.resolve(),
      log: (msg: string) => {
        logs.push(msg);
      },
    };

    const cmdLogin = parsearArgsRemota(['login', '--email', 'u@teste.com']);
    await executarComandoRemoto(cmdLogin, depsBase);

    const conteudoSalvo = await fs.readFile(arquivoSessao, 'utf8');
    expect(conteudoSalvo).toContain('access-token-falso');
    expect(conteudoSalvo).not.toContain('SenhaSecreta!123');

    let chamadasGet = 0;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer access-token-falso');

      if (url.endsWith('/tarefas') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ tarefaId: 't-abc', tetoUsdc: '0.03' }), { status: 202 }),
        );
      }

      chamadasGet += 1;
      if (chamadasGet === 1) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              tarefaId: 't-abc',
              status: 'EXECUTANDO',
              tetoUsdc: '0.03',
              gastoUsdc: '0',
              eventos: [{ tipo: 'TAREFA_CRIADA', timestamp: '2026-12-14', detalhes: {} }],
            }),
            { status: 200 },
          ),
        );
      }

      return Promise.resolve(
        new Response(
          JSON.stringify({
            tarefaId: 't-abc',
            status: 'CONCLUIDA',
            tetoUsdc: '0.03',
            gastoUsdc: '0.03',
            resposta: 'Loja A vence.',
            eventos: [
              { tipo: 'TAREFA_CRIADA', timestamp: '2026-12-14', detalhes: {} },
              {
                tipo: 'PAGAMENTO_BLOQUEADO',
                timestamp: '2026-12-14',
                detalhes: { motivo: 'TETO_INSUFICIENTE' },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    });

    const cmdExec = parsearArgsRemota(['executar', '--teto', '0.03', 'Pedido C2']);
    await executarComandoRemoto(cmdExec, { ...depsBase, fetchImpl: fetchMock });

    expect(logs.join('\n')).toContain('Loja A vence.');
    expect(logs.join('\n')).toContain('TETO_INSUFICIENTE');

    const cmdTarefa = parsearArgsRemota(['tarefa', 't-abc']);
    await executarComandoRemoto(cmdTarefa, { ...depsBase, fetchImpl: fetchMock });

    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('trata AccessToken ausente e erro no polling', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'x402-cli-err-'));
    const arquivoSessao = path.join(tmpDir, 'sessao.json');
    await fs.writeFile(
      arquivoSessao,
      JSON.stringify({
        email: 'u@teste.com',
        accessToken: 'tok',
        expiraEmMs: Date.now() + 3600_000,
        buyerApiUrl: 'https://b.test',
        userPoolClientId: 'c1',
      }),
    );

    cognitoMock.on(InitiateAuthCommand).resolves({ AuthenticationResult: {} });
    const deps = {
      cognito: new CognitoIdentityProviderClient({}),
      lerSenha: vi.fn(() => Promise.resolve('Senha!123456')),
      fetchImpl: vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === 'POST') {
          return Promise.resolve(
            new Response(JSON.stringify({ tarefaId: 't-fail', tetoUsdc: '0.01' }), { status: 202 }),
          );
        }
        return Promise.resolve(new Response('Erro polling', { status: 502 }));
      }),
      arquivoSessao,
      aguardarMs: () => Promise.resolve(),
      log: vi.fn(),
    };

    await expect(
      executarComandoRemoto(parsearArgsRemota(['login', '--email', 'u@teste.com']), deps),
    ).rejects.toThrow('AccessToken');
    await expect(
      executarComandoRemoto(parsearArgsRemota(['executar', 'Pedido']), deps),
    ).rejects.toThrow('polling');

    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('lê senha sem eco via stdin tratando backspace e Ctrl+C', async () => {
    const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      const p1 = lerSenhaSemEco('Senha: ');
      process.stdin.emit('data', 'ab\bc\r');
      await expect(p1).resolves.toBe('ac');

      const p2 = lerSenhaSemEco('Senha: ');
      process.stdin.emit('data', '\u0003');
      await expect(p2).rejects.toThrow('cancelada');
    } finally {
      writeSpy.mockRestore();
    }
  });
});
