import { LojaCuponsAplicaveisReqSchema, melhorCupom } from '@app/shared';
import { Hono } from 'hono';
import type { ConfigSeller } from '../config.js';
import { erroValidacao } from '../erros.js';

export interface DependenciasLoja {
  config: ConfigSeller;
  relogio: () => Date;
}

/** Cria o sub-roteador da rota POST /loja/cupons/aplicaveis (confirmação em tempo real). */
export function criarRotasLoja({ config, relogio }: DependenciasLoja): Hono {
  const app = new Hono();

  app.post('/loja/cupons/aplicaveis', async (c) => {
    const corpo: unknown = await c.req.json();
    const parsed = LojaCuponsAplicaveisReqSchema.safeParse(corpo);
    if (!parsed.success) {
      return erroValidacao(c, parsed.error.issues);
    }

    const agora = relogio();
    const dataRef = config.dataReferencia ?? agora.toISOString().slice(0, 10);

    return c.json(
      melhorCupom({
        loja: parsed.data.loja,
        itens: parsed.data.itens,
        perfil: parsed.data.perfil,
        dataRef,
        consultadoEm: agora.toISOString(),
      }),
    );
  });

  return app;
}
