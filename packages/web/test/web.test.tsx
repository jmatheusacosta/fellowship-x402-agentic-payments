import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Amplify } from 'aws-amplify';
import * as amplifyAuth from 'aws-amplify/auth';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { criarClienteApi, ErroApi, ErroNaoAutorizado, type ClienteApi } from '../src/api.js';
import { configurarAmplify, servicoAuthCognito, type ServicoAuth } from '../src/auth.js';
import { carregarConfigRuntime } from '../src/config.js';
import { BarraOrcamento } from '../src/componentes/BarraOrcamento.js';
import { CabecalhoSmartCart } from '../src/componentes/CabecalhoSmartCart.js';
import { CardRecomendacao } from '../src/componentes/CardRecomendacao.js';
import { TelaHistorico } from '../src/componentes/TelaHistorico.js';
import { TelaLogin } from '../src/componentes/TelaLogin.js';
import { TelaNovaTarefa } from '../src/componentes/TelaNovaTarefa.js';
import { TelaOfertas } from '../src/componentes/TelaOfertas.js';
import { TelaTarefa } from '../src/componentes/TelaTarefa.js';
import { criarAmbienteMockDev } from '../src/dev-mock.js';

vi.mock('aws-amplify/auth', () => ({
  signIn: vi.fn(),
  confirmSignIn: vi.fn(),
  fetchAuthSession: vi.fn(),
  signOut: vi.fn(),
}));

describe('Config runtime e Auth (@app/web)', () => {
  it('carrega /config.json removendo barras finais e rejeita inválidos', async () => {
    const cfg = await carregarConfigRuntime(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            regiao: 'us-east-1',
            userPoolId: 'pool-1',
            userPoolClientId: 'client-1',
            buyerApiUrl: 'https://buyer.teste///',
            sellerUrl: 'https://seller.teste/',
          }),
          { status: 200 },
        ),
      ),
    );
    expect(cfg.buyerApiUrl).toBe('https://buyer.teste');
    expect(cfg.sellerUrl).toBe('https://seller.teste');

    await expect(
      carregarConfigRuntime(() => Promise.resolve(new Response('', { status: 404 }))),
    ).rejects.toThrow('HTTP 404');

    await expect(
      carregarConfigRuntime(() => Promise.resolve(new Response('{}', { status: 200 }))),
    ).rejects.toThrow('incompleto');
  });

  it('configura Amplify e executa entrar/confirmarNovaSenha/obterAccessToken/sair', async () => {
    const cfgSpy = vi.spyOn(Amplify, 'configure').mockImplementation(() => undefined);
    configurarAmplify({
      regiao: 'us-east-1',
      userPoolId: 'pool-1',
      userPoolClientId: 'client-1',
      buyerApiUrl: 'https://buyer.teste',
      sellerUrl: 'https://seller.teste',
    });
    expect(cfgSpy).toHaveBeenCalledTimes(1);
    cfgSpy.mockRestore();

    vi.mocked(amplifyAuth.signIn).mockResolvedValueOnce({
      isSignedIn: false,
      nextStep: { signInStep: 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED' },
    } as never);
    expect(await servicoAuthCognito.entrar('u@teste.com', 'tmp')).toEqual({
      status: 'NOVA_SENHA_OBRIGATORIA',
    });

    vi.mocked(amplifyAuth.confirmSignIn).mockResolvedValueOnce({
      isSignedIn: true,
      nextStep: { signInStep: 'DONE' },
    } as never);
    expect(await servicoAuthCognito.confirmarNovaSenha('Nova!12345678')).toEqual({
      status: 'AUTENTICADO',
    });

    vi.mocked(amplifyAuth.signIn).mockResolvedValueOnce({
      isSignedIn: true,
      nextStep: { signInStep: 'DONE' },
    } as never);
    expect(await servicoAuthCognito.entrar('u@teste.com', 'Nova!12345678')).toEqual({
      status: 'AUTENTICADO',
    });

    vi.mocked(amplifyAuth.fetchAuthSession).mockResolvedValueOnce({
      tokens: { accessToken: { toString: () => 'jwt-access' } },
    } as never);
    expect(await servicoAuthCognito.obterAccessToken()).toBe('jwt-access');

    vi.mocked(amplifyAuth.signOut).mockResolvedValueOnce(undefined);
    await servicoAuthCognito.sair();
  });
});

describe('API client (@app/web)', () => {
  it('envia Authorization: Bearer <accessToken> e trata 401 chamando aoDesautorizar', async () => {
    const aoDesautorizar = vi.fn();
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer token-acesso-123');
      return Promise.resolve(
        new Response(JSON.stringify({ erro: 'Não autorizado' }), { status: 401 }),
      );
    });

    const api = criarClienteApi({
      buyerApiUrl: 'https://buyer.teste',
      sellerUrl: 'https://seller.teste',
      obterToken: () => Promise.resolve('token-acesso-123'),
      aoDesautorizar,
      fetchImpl: fetchMock,
    });

    await expect(api.obterConfig()).rejects.toBeInstanceOf(ErroNaoAutorizado);
    expect(aoDesautorizar).toHaveBeenCalledTimes(1);
  });

  it('executa criarTarefa, listarTarefas, buscarTarefa, listarOfertasSeller e erros', async () => {
    const apiSemToken = criarClienteApi({
      buyerApiUrl: 'https://buyer.teste',
      sellerUrl: 'https://seller.teste',
      obterToken: () => Promise.resolve(undefined),
    });
    await expect(apiSemToken.listarTarefas()).rejects.toBeInstanceOf(ErroNaoAutorizado);

    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/tarefas') && !url.includes('erro')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ tarefaId: 't1', status: 'PENDENTE', tetoUsdc: '0.03', tarefas: [] }),
            { status: 200 },
          ),
        );
      }
      if (url.includes('/tarefas/t1')) {
        return Promise.resolve(
          new Response(JSON.stringify({ tarefaId: 't1', eventos: [] }), { status: 200 }),
        );
      }
      if (url.endsWith('/ofertas')) {
        return Promise.resolve(
          new Response(JSON.stringify([{ id: 'agg', preco: { usdc: '0.01' } }]), { status: 200 }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ erro: 'Inválido' }), { status: 400 }));
    });

    const api = criarClienteApi({
      buyerApiUrl: 'https://buyer.teste',
      sellerUrl: 'https://seller.teste',
      obterToken: () => Promise.resolve('tok'),
      fetchImpl: fetchMock,
    });

    expect((await api.criarTarefa('Pedido', '0.03')).tarefaId).toBe('t1');
    expect(await api.listarTarefas()).toEqual([]);
    expect((await api.buscarTarefa('t1')).tarefaId).toBe('t1');
    expect(await api.listarOfertasSeller()).toEqual([{ id: 'agg', preco: { usdc: '0.01' } }]);

    const apiErro = criarClienteApi({
      buyerApiUrl: 'https://buyer.teste',
      sellerUrl: 'https://seller.teste',
      obterToken: () => Promise.resolve('tok'),
      fetchImpl: () =>
        Promise.resolve(new Response(JSON.stringify({ erro: 'Bad' }), { status: 400 })),
    });
    await expect(apiErro.obterConfig()).rejects.toBeInstanceOf(ErroApi);
    await expect(apiErro.listarOfertasSeller()).rejects.toBeInstanceOf(ErroApi);
  });
});

describe('TelaNovaTarefa', () => {
  it('valida teto negativo/texto localmente e envia tetoUsdc válido em POST /tarefas', async () => {
    const criarTarefa = vi.fn(() =>
      Promise.resolve({ tarefaId: 't-123', status: 'PENDENTE', tetoUsdc: '0.03' }),
    );
    const api = { criarTarefa } as unknown as ClienteApi;
    const aoCriarTarefa = vi.fn();

    render(
      <TelaNovaTarefa
        api={api}
        config={{
          tetoPadraoUsdc: '0.05',
          tetoMaximoUsdc: '0.05',
          rede: 'eip155:84532',
          sellerUrl: 'https://seller.teste',
        }}
        aoCriarTarefa={aoCriarTarefa}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText(/fone-bt-x1/i), {
      target: { value: 'Onde comprar fone-bt-x1?' },
    });

    // Abre Opções avançadas
    fireEvent.click(screen.getByRole('button', { name: /Opções avançadas/i }));
    const inputTeto = screen.getByLabelText(/Teto de gasto por tarefa/i);

    // Testa teto negativo
    fireEvent.change(inputTeto, { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Executar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('não negativo');
    expect(criarTarefa).not.toHaveBeenCalled();

    // Testa teto texto
    fireEvent.change(inputTeto, { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Executar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('não negativo');

    // Testa teto válido 0.03
    fireEvent.change(inputTeto, { target: { value: '0.03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Executar' }));

    await waitFor(() => {
      expect(criarTarefa).toHaveBeenCalledWith('Onde comprar fone-bt-x1?', '0.03');
      expect(aoCriarTarefa).toHaveBeenCalledWith('t-123');
    });
  });
});

describe('TelaTarefa', () => {
  it('exibe linha do tempo com eventos bloqueados, confirmados (link basescan) e resposta', async () => {
    const buscarTarefa = vi.fn(() =>
      Promise.resolve({
        tarefaId: 'tarefa-abc-123',
        pedido: 'Onde comprar fone-bt-x1?',
        status: 'CONCLUIDA' as const,
        tetoUsdc: '0.03',
        gastoUsdc: '0.03',
        tetoAtomico: '30000',
        disponivelAtomico: '0',
        reservadoAtomico: '0',
        gastoAtomico: '30000',
        resposta: '## Resultado\n\n| Loja | Total |\n|---|---|\n| Loja A | R$ 200,00 |',
        criadoEm: '2026-12-13T00:00:00Z',
        atualizadoEm: '2026-12-13T00:00:10Z',
        eventos: [
          {
            tipo: 'PAGAMENTO_CONFIRMADO',
            timestamp: '2026-12-13T00:00:05Z',
            detalhes: { fornecedorId: 'loja-cupons', txHash: '0xabc123456789' },
          },
          {
            tipo: 'PAGAMENTO_BLOQUEADO',
            timestamp: '2026-12-13T00:00:08Z',
            detalhes: { motivo: 'TETO_INSUFICIENTE', mensagem: 'Saldo insuficiente' },
          },
        ],
      }),
    );

    const api = { buscarTarefa } as unknown as ClienteApi;
    render(<TelaTarefa api={api} tarefaId="tarefa-abc-123" />);

    expect(await screen.findByText(/Pagamento bloqueado: TETO_INSUFICIENTE/i)).toBeInTheDocument();
    expect(screen.getByText(/bloqueado antes da assinatura KMS/i)).toBeInTheDocument();
    const linkTx = screen.getByRole('link', { name: /Ver transação na Base Sepolia/i });
    expect(linkTx).toHaveAttribute('href', 'https://sepolia.basescan.org/tx/0xabc123456789');
    expect(screen.getByText(/Recomendação SmartCart/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Resultado' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByText(/Loja A/i).length).toBeGreaterThanOrEqual(1);
  });

  it('exibe estado em execução, erro de API e botão Nova consulta em TelaTarefa', async () => {
    const aoNovaConsulta = vi.fn();
    const buscarTarefa = vi
      .fn()
      .mockResolvedValueOnce({
        tarefaId: 't-exec-1',
        pedido: 'Teste em andamento',
        status: 'EXECUTANDO' as const,
        tetoUsdc: '0.05',
        gastoUsdc: '0.03',
        tetoAtomico: '50000',
        disponivelAtomico: '0',
        reservadoAtomico: '20000',
        gastoAtomico: '30000',
        criadoEm: '2026-12-14T15:00:00Z',
        atualizadoEm: '2026-12-14T15:00:02Z',
        eventos: [
          {
            tipo: 'PAGAMENTO_AUTORIZADO',
            timestamp: '2026-12-14T15:00:01Z',
            detalhes: { fornecedorId: 'entregas', valorAtomico: '20000' },
          },
          {
            tipo: 'DECISAO_AGENTE',
            timestamp: '2026-12-14T15:00:02Z',
            detalhes: { ferramenta: 'comprar_cotacao_frete' },
          },
        ],
      })
      .mockRejectedValueOnce(new Error('Falha ao consultar tarefa'));

    const api = { buscarTarefa } as unknown as ClienteApi;
    render(<TelaTarefa api={api} tarefaId="t-exec-1" aoNovaConsulta={aoNovaConsulta} />);
    expect(
      await screen.findByText(/Agente em execução — atualizando em tempo real/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Nova consulta/i }));
    expect(aoNovaConsulta).toHaveBeenCalledTimes(1);

    render(<TelaTarefa api={api} tarefaId="t-exec-err" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao consultar tarefa');

    const semResposta = render(
      <CardRecomendacao
        tarefa={{
          tarefaId: 't-sem-resp',
          pedido: 'p',
          status: 'EXECUTANDO',
          tetoUsdc: '0.05',
          gastoUsdc: '0',
          tetoAtomico: '50000',
          disponivelAtomico: '50000',
          reservadoAtomico: '0',
          gastoAtomico: '0',
          criadoEm: '2026-12-14T15:00:00Z',
          atualizadoEm: '2026-12-14T15:00:00Z',
          eventos: [],
        }}
      />,
    );
    expect(semResposta.container).toBeEmptyDOMElement();

    render(
      <CardRecomendacao
        tarefa={{
          tarefaId: 't-com-calc',
          pedido: 'p',
          status: 'CONCLUIDA',
          tetoUsdc: '0.05',
          gastoUsdc: '0.05',
          tetoAtomico: '50000',
          disponivelAtomico: '0',
          reservadoAtomico: '0',
          gastoAtomico: '50000',
          resposta: 'Loja Aurora vence por R$ 200,00.',
          criadoEm: '2026-12-14T15:00:00Z',
          atualizadoEm: '2026-12-14T15:00:05Z',
          eventos: [
            {
              tipo: 'DECISAO_AGENTE',
              timestamp: '2026-12-14T15:00:04Z',
              detalhes: {
                ferramenta: 'calcular_preco_final',
                entrada: {
                  loja: 'loja-a',
                  subtotalCentavos: 20000,
                  descontoCentavos: 0,
                  freteCentavos: 0,
                },
              },
            },
          ],
        }}
      />,
    );
    expect(screen.getByText(/Loja Aurora \(A\) · R\$ 200,00/i)).toBeInTheDocument();
  });

  it('preenche cenários rápidos C2/C3 e renderiza BarraOrcamento com reservado', () => {
    const api = { criarTarefa: vi.fn() } as unknown as ClienteApi;
    render(
      <TelaNovaTarefa
        api={api}
        config={{
          tetoPadraoUsdc: '0.05',
          tetoMaximoUsdc: '0.10',
          rede: 'eip155:84532',
          sellerUrl: 'https://seller.teste',
        }}
        aoCriarTarefa={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /C2 · Teste de teto insuficiente/i }));
    const inputTeto = screen.getByLabelText(/Teto de gasto por tarefa/i);
    expect(inputTeto).toHaveValue('0.03');

    fireEvent.click(screen.getByRole('button', { name: /C3 · Dados gratuitos bastam/i }));
    expect(screen.getByLabelText(/O que você deseja comparar e comprar/i)).toHaveValue(
      'Qual loja vende o mouse-m3 mais barato com entrega para o CEP 01310-100?',
    );

    render(
      <BarraOrcamento
        tetoAtomico="50000"
        gastoAtomico="20000"
        reservadoAtomico="20000"
        disponivelAtomico="10000"
      />,
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByText('Próximo do limite')).toBeInTheDocument();
  });
});

describe('TelaOfertas e TelaHistorico', () => {
  it('exibe cards de ofertas públicas, estado vazio e retry em erro', async () => {
    const listarOfertasSeller = vi
      .fn()
      .mockRejectedValueOnce(new Error('Falha de rede no seller'))
      .mockResolvedValueOnce([
        {
          id: 'loja-cupons',
          metodo: 'POST',
          caminho: '/loja/cupons/aplicaveis',
          preco: { usdc: '0.03', atomico: '30000', ativo: '0x036', rede: 'eip155:84532' },
          cobertura: '3 lojas',
          atualizacao: 'Tempo real',
          util: 'Confirmar cupom exato',
          payTo: '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F',
        },
      ])
      .mockResolvedValueOnce([]);

    const api = { listarOfertasSeller } as unknown as ClienteApi;

    render(<TelaOfertas api={api} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha de rede no seller');
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }));
    expect(await screen.findByText('0.03 USDC')).toBeInTheDocument();
    expect(screen.getByText('Confirmar cupom exato')).toBeInTheDocument();
    expect(screen.getByText('0xe25b...B26F')).toBeInTheDocument();

    render(<TelaOfertas api={api} />);
    expect(
      await screen.findByText(/Nenhuma oferta paga publicada pelo seller/i),
    ).toBeInTheDocument();
  });

  it('exibe histórico com resumo, filtros, busca, estado vazio com CTA e retry em erro', async () => {
    const listarTarefas = vi
      .fn()
      .mockRejectedValueOnce(new Error('Falha ao buscar histórico'))
      .mockResolvedValueOnce([
        {
          tarefaId: 't-1',
          pedido: 'Comprar fone-bt-x1 em SP',
          status: 'CONCLUIDA' as const,
          tetoUsdc: '0.05',
          gastoUsdc: '0.05',
          tetoAtomico: '50000',
          disponivelAtomico: '0',
          reservadoAtomico: '0',
          gastoAtomico: '50000',
          criadoEm: '2026-12-14T15:00:00Z',
          atualizadoEm: '2026-12-14T15:00:08Z',
        },
        {
          tarefaId: 't-2',
          pedido: 'Comprar mouse-m3 barato',
          status: 'CONCLUIDA' as const,
          tetoUsdc: '0.05',
          gastoUsdc: '0',
          tetoAtomico: '50000',
          disponivelAtomico: '50000',
          reservadoAtomico: '0',
          gastoAtomico: '0',
          criadoEm: '2026-12-14T14:00:00Z',
          atualizadoEm: '2026-12-14T14:00:02Z',
        },
        {
          tarefaId: 't-3',
          pedido: 'Teclado mecânico erro',
          status: 'FALHOU' as const,
          tetoUsdc: '0.05',
          gastoUsdc: '0',
          tetoAtomico: '50000',
          disponivelAtomico: '50000',
          reservadoAtomico: '0',
          gastoAtomico: '0',
          criadoEm: '2026-12-14T13:00:00Z',
          atualizadoEm: '2026-12-14T13:00:02Z',
        },
      ])
      .mockResolvedValueOnce([]);

    const aoSelecionar = vi.fn();
    const aoCriarNova = vi.fn();
    const api = { listarTarefas } as unknown as ClienteApi;

    render(<TelaHistorico api={api} aoSelecionar={aoSelecionar} aoCriarNova={aoCriarNova} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao buscar histórico');
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }));

    expect(await screen.findByText(/Comprar fone-bt-x1 em SP/i)).toBeInTheDocument();
    expect(screen.getByText('Gasto zero')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Falhou' }));
    expect(screen.getByText(/Teclado mecânico erro/i)).toBeInTheDocument();
    expect(screen.queryByText(/Comprar fone-bt-x1 em SP/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
    fireEvent.change(screen.getByLabelText(/Buscar no histórico/i), {
      target: { value: 'inexistente-xyz' },
    });
    expect(
      screen.getByText(/Nenhuma tarefa corresponde aos filtros aplicados/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Limpar filtros/i }));
    fireEvent.click(screen.getByText(/Comprar fone-bt-x1 em SP/i));
    expect(aoSelecionar).toHaveBeenCalledWith('t-1');

    render(<TelaHistorico api={api} aoSelecionar={aoSelecionar} aoCriarNova={aoCriarNova} />);
    const botaoCta = await screen.findByRole('button', { name: /Criar primeira tarefa/i });
    fireEvent.click(botaoCta);
    expect(aoCriarNova).toHaveBeenCalledTimes(1);
  });
});

describe('App (fluxo de login e sessão)', () => {
  it('exige login com troca de senha temporária e carrega área autenticada', async () => {
    let tokenAtual: string | undefined;
    const auth: ServicoAuth = {
      entrar: vi.fn(() => Promise.resolve({ status: 'NOVA_SENHA_OBRIGATORIA' as const })),
      confirmarNovaSenha: vi.fn(() => {
        tokenAtual = 'access-ok';
        return Promise.resolve({ status: 'AUTENTICADO' as const });
      }),
      obterAccessToken: vi.fn(() => Promise.resolve(tokenAtual)),
      sair: vi.fn(() => Promise.resolve()),
    };

    const apiOverride = {
      obterConfig: vi.fn(() =>
        Promise.resolve({
          tetoPadraoUsdc: '0.05',
          tetoMaximoUsdc: '0.05',
          rede: 'eip155:84532',
          sellerUrl: 'https://seller.teste',
        }),
      ),
    } as unknown as ClienteApi;

    render(
      <App
        configRuntime={{
          regiao: 'us-east-1',
          userPoolId: 'us-east-1_x',
          userPoolClientId: 'c1',
          buyerApiUrl: 'https://buyer.teste',
          sellerUrl: 'https://seller.teste',
        }}
        auth={auth}
        apiOverride={apiOverride}
      />,
    );

    expect(await screen.findByText(/Acesso exclusivo por convite/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'u@teste.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'TempPass!1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText(/Defina sua nova senha definitiva/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nova senha'), {
      target: { value: 'NovaSenhaForte!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar nova senha' }));

    expect(await screen.findByText(/Nova tarefa de compra/i)).toBeInTheDocument();
    expect(screen.getByText(/Base Sepolia · eip155:84532/i)).toBeInTheDocument();
  });

  it('exibe erro acessível no login e suporta modo demonstração local', async () => {
    const authErro: ServicoAuth = {
      entrar: vi.fn(() => Promise.reject(new Error('Credenciais inválidas'))),
      confirmarNovaSenha: vi.fn(),
      obterAccessToken: vi.fn(() => Promise.resolve(undefined)),
      sair: vi.fn(),
    };

    render(<TelaLogin auth={authErro} aoAutenticar={vi.fn()} />);
    expect(screen.getByText(/Consulta catálogos gratuitos/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciais inválidas');

    const mock = criarAmbienteMockDev();
    render(
      <App
        configRuntime={{
          regiao: 'us-east-1',
          userPoolId: 'mock-pool',
          userPoolClientId: 'mock-client',
          buyerApiUrl: 'https://buyer.mock.local',
          sellerUrl: 'https://seller.mock.local',
        }}
        auth={mock.auth}
        apiOverride={mock.api}
        modoMockDev
      />,
    );

    expect(
      await screen.findByText(/Modo demonstração local \(dados simulados — fora da AWS\)/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Histórico/i }));
    expect(await screen.findByText(/mouse-m3/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ofertas do seller/i }));
    expect(await screen.findByText(/\/loja\/cupons\/aplicaveis/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sair/i }));
    expect(await screen.findByText(/Acesso exclusivo por convite/i)).toBeInTheDocument();

    const criada = await mock.api.criarTarefa('Teste mock', '0.05');
    expect(criada.status).toBe('EXECUTANDO');
    expect((await mock.api.buscarTarefa(criada.tarefaId)).status).toBe('EXECUTANDO');
    expect((await mock.api.buscarTarefa(criada.tarefaId)).status).toBe('CONCLUIDA');
  });
});

describe('CabecalhoSmartCart', () => {
  it('destaca aba ativa e dispara callbacks de navegação e saída', () => {
    const aoMudarAba = vi.fn();
    const aoSair = vi.fn();
    render(
      <CabecalhoSmartCart
        rede="eip155:84532"
        abaAtiva="nova"
        temTarefaSelecionada
        aoMudarAba={aoMudarAba}
        aoSair={aoSair}
      />,
    );

    expect(screen.getByText('SmartCart')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nova tarefa/i })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(screen.getByRole('button', { name: /Tarefa atual/i }));
    expect(aoMudarAba).toHaveBeenCalledWith('tarefa');
    fireEvent.click(screen.getByRole('button', { name: /Sair/i }));
    expect(aoSair).toHaveBeenCalledTimes(1);
  });
});
