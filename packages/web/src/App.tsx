import { useCallback, useEffect, useMemo, useState } from 'react';
import { criarClienteApi, type ClienteApi, type ConfigBackend, ErroNaoAutorizado } from './api.js';
import { configurarAmplify, servicoAuthCognito, type ServicoAuth } from './auth.js';
import { CabecalhoSmartCart, type AbaSmartCart } from './componentes/CabecalhoSmartCart.js';
import { TelaHistorico } from './componentes/TelaHistorico.js';
import { TelaLogin } from './componentes/TelaLogin.js';
import { TelaNovaTarefa } from './componentes/TelaNovaTarefa.js';
import { TelaOfertas } from './componentes/TelaOfertas.js';
import { TelaTarefa } from './componentes/TelaTarefa.js';
import { carregarConfigRuntime, type ConfigRuntime } from './config.js';
import { criarAmbienteMockDev } from './dev-mock.js';

export interface PropsApp {
  readonly configRuntime: ConfigRuntime;
  readonly auth?: ServicoAuth;
  readonly apiOverride?: ClienteApi;
  readonly modoMockDev?: boolean;
}

export function App({
  configRuntime,
  auth = servicoAuthCognito,
  apiOverride,
  modoMockDev = false,
}: PropsApp) {
  const [autenticado, setAutenticado] = useState(false);
  const [verificandoSessao, setVerificandoSessao] = useState(true);
  const [configBackend, setConfigBackend] = useState<ConfigBackend | null>(null);
  const [aba, setAba] = useState<AbaSmartCart>('nova');
  const [tarefaSelecionadaId, setTarefaSelecionadaId] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  const aoDesautorizar = useCallback(() => {
    setAutenticado(false);
    setConfigBackend(null);
  }, []);

  const api = useMemo(
    () =>
      apiOverride ??
      criarClienteApi({
        buyerApiUrl: configRuntime.buyerApiUrl,
        sellerUrl: configRuntime.sellerUrl,
        obterToken: () => auth.obterAccessToken(),
        aoDesautorizar,
      }),
    [apiOverride, auth, aoDesautorizar, configRuntime.buyerApiUrl, configRuntime.sellerUrl],
  );

  const carregarSessao = useCallback(async () => {
    setVerificandoSessao(true);
    setErroGeral(null);
    try {
      const token = await auth.obterAccessToken();
      if (!token) {
        setAutenticado(false);
        return;
      }
      const cfg = await api.obterConfig();
      setConfigBackend(cfg);
      setAutenticado(true);
    } catch (err) {
      if (err instanceof ErroNaoAutorizado) {
        setAutenticado(false);
      } else {
        setErroGeral(err instanceof Error ? err.message : 'Erro ao inicializar sessão');
      }
    } finally {
      setVerificandoSessao(false);
    }
  }, [api, auth]);

  useEffect(() => {
    void carregarSessao();
  }, [carregarSessao]);

  const bannerMock = modoMockDev ? (
    <div className="banner-mock" role="status">
      Modo demonstração local (dados simulados — fora da AWS)
    </div>
  ) : null;

  if (verificandoSessao) {
    return (
      <div className="layout-shell">
        {bannerMock}
        <main className="container">
          <section className="card estado-carregando" aria-busy="true">
            <h2>SmartCart</h2>
            <p className="subtitulo">Verificando sessão autenticada...</p>
          </section>
        </main>
      </div>
    );
  }

  if (!autenticado || !configBackend) {
    return (
      <div className="layout-shell">
        {bannerMock}
        <main className="container">
          {erroGeral && (
            <p className="erro" role="alert" style={{ marginBottom: '1rem' }}>
              {erroGeral}
            </p>
          )}
          <TelaLogin
            auth={auth}
            aoAutenticar={() => {
              void carregarSessao();
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="layout-shell">
      {bannerMock}
      <CabecalhoSmartCart
        rede={configBackend.rede}
        abaAtiva={aba}
        temTarefaSelecionada={Boolean(tarefaSelecionadaId)}
        aoMudarAba={setAba}
        aoSair={() => {
          void auth.sair().then(() => {
            aoDesautorizar();
          });
        }}
      />

      <main className="container">
        {aba === 'nova' && (
          <TelaNovaTarefa
            api={api}
            config={configBackend}
            aoCriarTarefa={(id) => {
              setTarefaSelecionadaId(id);
              setAba('tarefa');
            }}
          />
        )}
        {aba === 'tarefa' && tarefaSelecionadaId && (
          <TelaTarefa
            api={api}
            tarefaId={tarefaSelecionadaId}
            aoNovaConsulta={() => {
              setAba('nova');
            }}
          />
        )}
        {aba === 'historico' && (
          <TelaHistorico
            api={api}
            aoSelecionar={(id) => {
              setTarefaSelecionadaId(id);
              setAba('tarefa');
            }}
            aoCriarNova={() => {
              setAba('nova');
            }}
          />
        )}
        {aba === 'ofertas' && <TelaOfertas api={api} />}
      </main>

      <footer className="rodape-shell">
        <strong>SmartCart</strong> · protocolo <strong>x402 v2</strong> · custódia{' '}
        <strong>AWS KMS</strong> · rede de teste <strong>Base Sepolia</strong>
      </footer>
    </div>
  );
}

const isModoMockDev = import.meta.env.DEV && import.meta.env.MODE === 'mock';

export function AppRoot() {
  const mockDev = useMemo(() => (isModoMockDev ? criarAmbienteMockDev() : null), []);
  const [configRuntime, setConfigRuntime] = useState<ConfigRuntime | null>(() =>
    mockDev ? mockDev.configRuntime : null,
  );
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (mockDev) {
      return;
    }
    carregarConfigRuntime()
      .then((cfg) => {
        configurarAmplify(cfg);
        setConfigRuntime(cfg);
      })
      .catch((err: unknown) => {
        setErro(err instanceof Error ? err.message : 'Erro ao carregar configuração');
      });
  }, [mockDev]);

  if (erro) {
    return (
      <main className="container">
        <section className="card">
          <h1>SmartCart</h1>
          <p className="erro" role="alert">
            {erro}
          </p>
        </section>
      </main>
    );
  }

  if (!configRuntime) {
    return (
      <main className="container">
        <section className="card estado-carregando" aria-busy="true">
          <h2>SmartCart</h2>
          <p className="subtitulo">Carregando configuração...</p>
        </section>
      </main>
    );
  }

  if (mockDev) {
    return (
      <App
        configRuntime={configRuntime}
        auth={mockDev.auth}
        apiOverride={mockDev.api}
        modoMockDev
      />
    );
  }

  return <App configRuntime={configRuntime} />;
}
