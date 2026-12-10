import { EntregasCotacoesReqSchema, cotarFrete } from '@app/shared';
import { Hono } from 'hono';
import { erroValidacao } from '../erros.js';

/** Cria o sub-roteador da rota POST /entregas/cotacoes. */
export function criarRotasEntregas(): Hono {
  const app = new Hono();

  app.post('/entregas/cotacoes', async (c) => {
    const corpo: unknown = await c.req.json();
    const parsed = EntregasCotacoesReqSchema.safeParse(corpo);
    if (!parsed.success) {
      return erroValidacao(c, parsed.error.issues);
    }

    return c.json(cotarFrete(parsed.data.cep, parsed.data.ofertas));
  });

  return app;
}
