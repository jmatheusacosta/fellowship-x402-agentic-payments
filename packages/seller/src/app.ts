import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { ConfigSeller } from './config.js';
import { registrarErros } from './erros.js';
import { criarRotasAgregador } from './rotas/agregador.js';
import { criarRotasEntregas } from './rotas/entregas.js';
import { criarRotasGratuitas } from './rotas/gratuitas.js';
import { criarRotasLoja } from './rotas/loja.js';

export interface DependenciasSeller {
  config: ConfigSeller;
  relogio?: () => Date;
}

/** Monta o app Hono completo do seller com CORS, logs estruturados e rotas. */
export function criarApp(deps: DependenciasSeller): Hono {
  const relogio = deps.relogio ?? (() => new Date());
  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'PAYMENT-SIGNATURE', 'Authorization'],
      exposeHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE'],
    }),
  );

  app.use('*', async (c, next) => {
    const inicio = Date.now();
    await next();
    console.log(
      JSON.stringify({
        evento: 'http_requisicao',
        metodo: c.req.method,
        caminho: c.req.path,
        status: c.res.status,
        duracaoMs: Date.now() - inicio,
      }),
    );
  });

  registrarErros(app);
  app.route('/', criarRotasGratuitas({ config: deps.config, relogio }));
  app.route('/', criarRotasAgregador({ config: deps.config, relogio }));
  app.route('/', criarRotasLoja({ config: deps.config, relogio }));
  app.route('/', criarRotasEntregas());

  return app;
}
