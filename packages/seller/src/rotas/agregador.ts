import { AgregadorCuponsQuerySchema, cuponsPublicos } from '@app/shared';
import { Hono } from 'hono';
import type { ConfigSeller } from '../config.js';
import { erroValidacao } from '../erros.js';

export interface DependenciasAgregador {
  config: ConfigSeller;
  relogio: () => Date;
}

/** Cria o sub-roteador da rota GET /agregador/cupons (cupons públicos). */
export function criarRotasAgregador({ config, relogio }: DependenciasAgregador): Hono {
  const app = new Hono();

  app.get('/agregador/cupons', (c) => {
    const parsed = AgregadorCuponsQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return erroValidacao(c, parsed.error.issues);
    }

    const agora = relogio();
    const dataRef = config.dataReferencia ?? agora.toISOString().slice(0, 10);

    return c.json({
      cupons: cuponsPublicos({
        sku: parsed.data.sku,
        loja: parsed.data.loja,
        dataRef,
      }),
      atualizadoEm: agora.toISOString(),
      aviso: 'Elegibilidade não confirmada',
    });
  });

  return app;
}
