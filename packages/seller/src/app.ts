import { type FacilitatorClient, HTTPFacilitatorClient } from '@x402/core/server';
import type { Network } from '@x402/core/types';
import { paymentMiddleware } from '@x402/hono';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { criarCarregadorCredenciaisSsm, criarCreateAuthHeadersCdp } from './cdp-auth.js';
import type { ConfigSeller } from './config.js';
import { registrarErros } from './erros.js';
import { criarRotasAgregador } from './rotas/agregador.js';
import { criarRotasEntregas } from './rotas/entregas.js';
import { criarRotasGratuitas } from './rotas/gratuitas.js';
import { criarRotasLoja } from './rotas/loja.js';
import {
  criarConfigRotasPagas,
  criarMiddlewareValidacaoPrePagamento,
  criarServidorX402,
} from './x402.js';

export interface DependenciasSeller {
  config: ConfigSeller;
  relogio?: () => Date;
  facilitador?: FacilitatorClient;
}

/** Cria o cliente HTTP do facilitador (com autenticação JWT CDP via env/SSM quando configurada). */
export function criarFacilitadorPadrao(config: ConfigSeller): FacilitatorClient {
  if (config.cdpCredenciais) {
    const credenciais = config.cdpCredenciais;
    return new HTTPFacilitatorClient({
      url: config.facilitatorUrl,
      createAuthHeaders: criarCreateAuthHeadersCdp(config.facilitatorUrl, () =>
        Promise.resolve(credenciais),
      ),
    });
  }
  if (config.cdpSsmParamName) {
    return new HTTPFacilitatorClient({
      url: config.facilitatorUrl,
      createAuthHeaders: criarCreateAuthHeadersCdp(
        config.facilitatorUrl,
        criarCarregadorCredenciaisSsm(config.cdpSsmParamName),
      ),
    });
  }
  return new HTTPFacilitatorClient({ url: config.facilitatorUrl });
}

/** Monta o app Hono completo do seller com CORS, logs estruturados, x402 v2 e rotas. */
export function criarApp(deps: DependenciasSeller): Hono {
  const relogio = deps.relogio ?? (() => new Date());
  const facilitador = deps.facilitador ?? criarFacilitadorPadrao(deps.config);
  const rede = deps.config.rede as Network;
  const servidorX402 = criarServidorX402(facilitador, rede);
  const rotasPagas = criarConfigRotasPagas(deps.config.payTo, rede);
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

  app.use('*', criarMiddlewareValidacaoPrePagamento());
  app.use(paymentMiddleware(rotasPagas, servidorX402));

  registrarErros(app);
  app.route('/', criarRotasGratuitas({ config: deps.config, relogio }));
  app.route('/', criarRotasAgregador({ config: deps.config, relogio }));
  app.route('/', criarRotasLoja({ config: deps.config, relogio }));
  app.route('/', criarRotasEntregas());

  return app;
}
