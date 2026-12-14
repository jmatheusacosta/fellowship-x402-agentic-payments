import { useCallback, useEffect, useMemo, useState } from 'react';
import { criarClienteApi, type ClienteApi, type ConfigBackend, ErroNaoAutorizado } from './api.js';
import { configurarAmplify, servicoAuthCognito, type ServicoAuth } from './auth.js';
import { carregarConfigRuntime, type ConfigRuntime } from './config.js';
import { TelaHistorico, TelaOfertas } from './componentes/TelaHistoricoOfertas.js';
import { TelaLogin } from './componentes/TelaLogin.js';
import { TelaNovaTarefa } from './componentes/TelaNovaTarefa.js';
import { TelaTarefa } from './componentes/TelaTarefa.js';

type Aba = 'nova' | 'tarefa' | 'historico' | 'ofertas';

export interface PropsApp {
  readonly configRuntime: ConfigRuntime;
  readonly auth?: ServicoAuth;
  readonly apiOverride?: ClienteApi;
}

export function App({ configRuntime, auth = servicoAuthCognito, apiOverride }: PropsApp) {
  const [autenticado, setAutenticado] = useState(false);
  const [verificandoSessao, setVerificandoSessao] = useState(true);
  const [configBackend, setConfigBackend] = useState<ConfigBackend | null>(null);
  const [aba, setAba] = useState<Aba>('nova');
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

  if (verificandoSessao) {
    return (
      <main className="container">
        <p>Carregando sessão...</p>
      </main>
    );
  }

  if (!autenticado || !configBackend) {
    return (
      <main className="container">
        {erroGeral && (
          <p className="erro" role="alert">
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
    );
  }

  return (
    <div className="layout">
      <header className="topbar">
        <div>
          <strong>Comprador Agêntico x402</strong>
          <span className="rede-pill">{configBackend.rede}</span>
        </div>
        <nav className="menu">
          <button
            type="button"
            className={aba === 'nova' ? 'ativo' : ''}
            onClick={() => {
              setAba('nova');
            }}
          >
            Nova tarefa
          </button>
          {tarefaSelecionadaId && (
            <button
              type="button"
              className={aba === 'tarefa' ? 'ativo' : ''}
              onClick={() => {
                setAba('tarefa');
              }}
            >
              Tarefa atual
            </button>
          )}
          <button
            type="button"
            className={aba === 'historico' ? 'ativo' : ''}
            onClick={() => {
              setAba('historico');
            }}
          >
            Histórico
          </button>
          <button
            type="button"
            className={aba === 'ofertas' ? 'ativo' : ''}
            onClick={() => {
              setAba('ofertas');
            }}
          >
            Ofertas do seller
          </button>
          <button
            type="button"
            className="secundario"
            onClick={() => {
              void auth.sair().then(() => {
                aoDesautorizar();
              });
            }}
          >
            Sair
          </button>
        </nav>
      </header>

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
          <TelaTarefa api={api} tarefaId={tarefaSelecionadaId} />
        )}
        {aba === 'historico' && (
          <TelaHistorico
            api={api}
            aoSelecionar={(id) => {
              setTarefaSelecionadaId(id);
              setAba('tarefa');
            }}
          />
        )}
        {aba === 'ofertas' && <TelaOfertas api={api} />}
      </main>
    </div>
  );
}

export function AppRoot() {
  const [configRuntime, setConfigRuntime] = useState<ConfigRuntime | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    carregarConfigRuntime()
      .then((cfg) => {
        configurarAmplify(cfg);
        setConfigRuntime(cfg);
      })
      .catch((err: unknown) => {
        setErro(err instanceof Error ? err.message : 'Erro ao carregar configuração');
      });
  }, []);

  if (erro) {
    return (
      <main className="container">
        <p className="erro" role="alert">
          {erro}
        </p>
      </main>
    );
  }

  if (!configRuntime) {
    return (
      <main className="container">
        <p>Carregando configuração...</p>
      </main>
    );
  }

  return <App configRuntime={configRuntime} />;
}
