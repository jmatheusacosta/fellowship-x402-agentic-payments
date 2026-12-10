import { CatalogoQuerySchema, OFERTAS_PAGAS, VERSAO, montarCatalogo } from '@app/shared';
import { Hono } from 'hono';
import type { ConfigSeller } from '../config.js';
import { erroValidacao } from '../erros.js';

export interface DependenciasGratuitas {
  config: ConfigSeller;
  relogio: () => Date;
}

/** Cria o sub-roteador com as rotas gratuitas de descoberta e saúde do seller. */
export function criarRotasGratuitas({ config, relogio }: DependenciasGratuitas): Hono {
  const app = new Hono();

  app.get('/saude', (c) => c.json({ status: 'ok', versao: VERSAO }));

  app.get('/ofertas', (c) => {
    const ofertas = OFERTAS_PAGAS.map((oferta) => ({
      id: oferta.id,
      metodo: oferta.metodo,
      caminho: oferta.caminho,
      preco: {
        usdc: oferta.precoUsdc,
        atomico: oferta.precoAtomico.toString(),
        ativo: oferta.ativo,
        rede: oferta.rede,
      },
      payTo: config.payTo,
      cobertura: oferta.cobertura,
      atualizacao: oferta.atualizacao,
      util: oferta.util,
    }));
    return c.json(ofertas);
  });

  app.get('/catalogo', (c) => {
    const parsed = CatalogoQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return erroValidacao(c, parsed.error.issues);
    }

    const itens = montarCatalogo({
      sku: parsed.data.sku,
      cep: parsed.data.cep,
      atualizadoEm: relogio().toISOString(),
    });

    if (parsed.data.sku) {
      return c.json(itens[0]);
    }
    return c.json(itens);
  });

  return app;
}
