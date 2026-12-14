import { useState, type SyntheticEvent } from 'react';
import type { ServicoAuth } from '../auth.js';

interface PropsTelaLogin {
  readonly auth: ServicoAuth;
  readonly aoAutenticar: () => void;
}

export function TelaLogin({ auth, aoAutenticar }: PropsTelaLogin) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [etapaNovaSenha, setEtapaNovaSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function aoEnviarLogin(e: SyntheticEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const res = await auth.entrar(email.trim(), senha);
      if (res.status === 'NOVA_SENHA_OBRIGATORIA') {
        setEtapaNovaSenha(true);
      } else {
        aoAutenticar();
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao autenticar');
    } finally {
      setCarregando(false);
    }
  }

  async function aoEnviarNovaSenha(e: SyntheticEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      await auth.confirmarNovaSenha(novaSenha);
      aoAutenticar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao definir nova senha');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <section className="card login-card">
      <h1>Comprador Agêntico x402</h1>
      <p className="subtitulo">Acesso restrito a contas convidadas (Cognito)</p>

      {!etapaNovaSenha ? (
        <form onSubmit={(e) => void aoEnviarLogin(e)} className="formulario">
          <label>
            E-mail
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
              required
              autoComplete="username"
              placeholder="seu-email@exemplo.com"
            />
          </label>
          <label>
            Senha
            <input
              type="password"
              value={senha}
              onChange={(e) => {
                setSenha(e.target.value);
              }}
              required
              autoComplete="current-password"
            />
          </label>
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" disabled={carregando}>
            {carregando ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void aoEnviarNovaSenha(e)} className="formulario">
          <p className="aviso">Primeiro acesso detectado. Defina sua nova senha definitiva:</p>
          <label>
            Nova senha
            <input
              type="password"
              value={novaSenha}
              onChange={(e) => {
                setNovaSenha(e.target.value);
              }}
              required
              minLength={12}
              autoComplete="new-password"
            />
          </label>
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" disabled={carregando}>
            {carregando ? 'Salvando...' : 'Confirmar nova senha'}
          </button>
        </form>
      )}
    </section>
  );
}
