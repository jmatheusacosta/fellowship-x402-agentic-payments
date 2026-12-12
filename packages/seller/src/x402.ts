import {
  AgregadorCuponsQuerySchema,
  EntregasCotacoesReqSchema,
  LojaCuponsAplicaveisReqSchema,
  OFERTAS_PAGAS,
} from '@app/shared';
import { type FacilitatorClient, type RoutesConfig, x402ResourceServer } from '@x402/core/server';
import type { Network } from '@x402/core/types';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import type { MiddlewareHandler } from 'hono';
import { erroValidacao } from './erros.js';

/** Cria o servidor de recursos x402 v2 registrado para a rede EVM configurada. */
export function criarServidorX402(
  facilitador: FacilitatorClient,
  rede: Network,
): x402ResourceServer {
  return new x402ResourceServer(facilitador).register(rede, new ExactEvmScheme());
}

/** Monta a tabela de rotas pagas a partir da fonte única OFERTAS_PAGAS. */
export function criarConfigRotasPagas(payTo: string, rede: Network): RoutesConfig {
  return Object.fromEntries(
    OFERTAS_PAGAS.map((oferta) => [
      `${oferta.metodo} ${oferta.caminho}`,
      {
        accepts: [
          {
            scheme: 'exact',
            price: {
              amount: oferta.precoAtomico.toString(),
              asset: oferta.ativo,
              extra: { name: 'USDC', version: '2' },
            },
            network: rede,
            payTo,
          },
        ],
        description: oferta.util,
        mimeType: 'application/json',
      },
    ]),
  );
}

/**
 * Valida entradas das rotas pagas antes do middleware x402 para evitar cobrança
 * em requisições malformadas (retorna 400 antes do desafio 402).
 */
export function criarMiddlewareValidacaoPrePagamento(): MiddlewareHandler {
  return async (c, next) => {
    const metodo = c.req.method;
    const caminho = c.req.path;

    if (metodo === 'GET' && caminho === '/agregador/cupons') {
      const parsed = AgregadorCuponsQuerySchema.safeParse(c.req.query());
      if (!parsed.success) {
        return erroValidacao(c, parsed.error.issues);
      }
      return next();
    }

    if (
      metodo === 'POST' &&
      (caminho === '/loja/cupons/aplicaveis' || caminho === '/entregas/cotacoes')
    ) {
      let corpo: unknown;
      try {
        corpo = await c.req.raw.clone().json();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'JSON inválido';
        return c.json({ erro: 'Corpo JSON inválido', detalhes: [msg] }, 400);
      }

      const schema =
        caminho === '/loja/cupons/aplicaveis'
          ? LojaCuponsAplicaveisReqSchema
          : EntregasCotacoesReqSchema;
      const parsed = schema.safeParse(corpo);
      if (!parsed.success) {
        return erroValidacao(c, parsed.error.issues);
      }
    }

    return next();
  };
}
