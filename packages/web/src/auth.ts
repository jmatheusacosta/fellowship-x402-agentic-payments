import { Amplify } from 'aws-amplify';
import { confirmSignIn, fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import type { ConfigRuntime } from './config.js';

export type ResultadoLogin =
  { readonly status: 'AUTENTICADO' } | { readonly status: 'NOVA_SENHA_OBRIGATORIA' };

export interface ServicoAuth {
  entrar(email: string, senha: string): Promise<ResultadoLogin>;
  confirmarNovaSenha(novaSenha: string): Promise<ResultadoLogin>;
  obterAccessToken(): Promise<string | undefined>;
  sair(): Promise<void>;
}

/** Configura o Amplify Auth v6 com o User Pool e App Client do Cognito. */
export function configurarAmplify(config: ConfigRuntime): void {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: config.userPoolId,
        userPoolClientId: config.userPoolClientId,
      },
    },
  });
}

/** Implementação padrão de autenticação SRP com Cognito via Amplify v6. */
export const servicoAuthCognito: ServicoAuth = {
  async entrar(email, senha) {
    const res = await signIn({ username: email, password: senha });
    if (res.nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') {
      return { status: 'NOVA_SENHA_OBRIGATORIA' };
    }
    if (res.isSignedIn || res.nextStep.signInStep === 'DONE') {
      return { status: 'AUTENTICADO' };
    }
    throw new Error(`Etapa de login não suportada: ${res.nextStep.signInStep}`);
  },

  async confirmarNovaSenha(novaSenha) {
    const res = await confirmSignIn({ challengeResponse: novaSenha });
    if (res.isSignedIn || res.nextStep.signInStep === 'DONE') {
      return { status: 'AUTENTICADO' };
    }
    throw new Error(`Falha ao confirmar nova senha: ${res.nextStep.signInStep}`);
  },

  async obterAccessToken() {
    const session = await fetchAuthSession();
    return session.tokens?.accessToken.toString();
  },

  async sair() {
    await signOut();
  },
};
