import type { Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';

export interface IssueValidacao {
  path: readonly PropertyKey[];
  message: string;
}

/** Responde 400 com lista legível de problemas de validação Zod. */
export function erroValidacao(c: Context, issues: readonly IssueValidacao[]): Response {
  const detalhes = issues.map((issue) => {
    const caminho = issue.path.map(String).join('.');
    return caminho ? `${caminho}: ${issue.message}` : issue.message;
  });
  return c.json({ erro: 'Dados de entrada inválidos', detalhes }, 400);
}

/** Registra handlers globais de 404 e erros inesperados sem expor stack trace. */
export function registrarErros(app: Hono): void {
  app.notFound((c) => c.json({ erro: 'Rota não encontrada' }, 404));

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ erro: err.message }, err.status);
    }
    if (err instanceof SyntaxError) {
      return c.json({ erro: 'Corpo JSON inválido', detalhes: [err.message] }, 400);
    }
    console.error(
      JSON.stringify({
        evento: 'http_erro_interno',
        caminho: c.req.path,
        mensagem: err instanceof Error ? err.message : 'Erro desconhecido',
      }),
    );
    return c.json({ erro: 'Erro interno do servidor' }, 500);
  });
}
