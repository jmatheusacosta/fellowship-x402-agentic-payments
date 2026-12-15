import { CognitoJwtVerifier } from 'aws-jwt-verify';

export interface UsuarioAutenticado {
  readonly sub: string;
  readonly email?: string;
  readonly username?: string;
}

export type VerificadorToken = (token: string) => Promise<UsuarioAutenticado>;

export interface OpcoesVerificadorCognito {
  readonly userPoolId: string;
  readonly clientId: string;
}

/**
 * Cria verificador de tokens de acesso do Cognito (`tokenUse: 'access'`).
 */
export function criarVerificadorCognito(opcoes: OpcoesVerificadorCognito): VerificadorToken {
  const verifier = CognitoJwtVerifier.create({
    userPoolId: opcoes.userPoolId,
    tokenUse: 'access',
    clientId: opcoes.clientId,
  });

  return async (token: string): Promise<UsuarioAutenticado> => {
    const payload = await verifier.verify(token);
    const username = typeof payload.username === 'string' ? payload.username : undefined;
    const email = typeof payload.email === 'string' ? payload.email : undefined;
    return {
      sub: payload.sub,
      ...(username ? { username } : {}),
      ...(email ? { email } : {}),
    };
  };
}
