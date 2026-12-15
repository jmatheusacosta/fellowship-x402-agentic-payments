import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { usdcParaAtomico } from '@app/shared';
import { z } from 'zod';
import type { UsuarioAutenticado, VerificadorToken } from './auth.js';
import type { DetalhesTarefa, RepositorioTarefas, ResumoTarefa } from './repositorio.js';

const CriarTarefaBodySchema = z.object({
  pedido: z.string().trim().min(3, 'Pedido muito curto').max(2000, 'Pedido muito longo'),
  opcoes: z
    .object({
      tetoUsdc: z.string().trim().optional(),
    })
    .optional(),
});

export interface ConfigApiBuyer {
  readonly tetoPadraoUsdc: string;
  readonly tetoMaximoUsdc: string;
  readonly rede: string;
  readonly sellerUrl: string;
  readonly corsOrigins?: readonly string[];
}

export interface DependenciasApiBuyer {
  readonly repositorio: RepositorioTarefas;
  readonly verificarToken: VerificadorToken;
  readonly invocarWorker: (tarefaId: string) => Promise<void>;
  readonly config: ConfigApiBuyer;
}

interface EnvApiBuyer {
  Variables: {
    usuario: UsuarioAutenticado;
  };
}

function serializarResumo(t: ResumoTarefa) {
  return {
    tarefaId: t.tarefaId,
    donoSub: t.donoSub,
    pedido: t.pedido,
    status: t.status,
    tetoUsdc: t.tetoUsdc,
    gastoUsdc: t.gastoUsdc,
    tetoAtomico: t.tetoAtomico.toString(),
    disponivelAtomico: t.disponivelAtomico.toString(),
    reservadoAtomico: t.reservadoAtomico.toString(),
    gastoAtomico: t.gastoAtomico.toString(),
    ...(t.resposta !== undefined ? { resposta: t.resposta } : {}),
    criadoEm: t.criadoEm,
    atualizadoEm: t.atualizadoEm,
  };
}

function serializarDetalhes(t: DetalhesTarefa) {
  return {
    ...serializarResumo(t),
    eventos: t.eventos,
  };
}

/**
 * Cria a API HTTP do buyer em Hono com dupla verificação de token de acesso Cognito.
 */
export function criarAppBuyer(deps: DependenciasApiBuyer): Hono<EnvApiBuyer> {
  const app = new Hono<EnvApiBuyer>();
  const tetoMaximoAtomico = usdcParaAtomico(deps.config.tetoMaximoUsdc);

  app.use(
    '*',
    cors({
      origin: deps.config.corsOrigins ? [...deps.config.corsOrigins] : ['http://localhost:5173'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type'],
    }),
  );

  app.use('*', async (c, next) => {
    if (c.req.method === 'OPTIONS') {
      await next();
      return;
    }

    const auth = c.req.header('authorization');
    if (!auth?.startsWith('Bearer ')) {
      return c.json({ erro: 'Token de acesso ausente' }, 401);
    }

    const token = auth.slice('Bearer '.length).trim();
    if (!token) {
      return c.json({ erro: 'Token de acesso vazio' }, 401);
    }

    try {
      const usuario = await deps.verificarToken(token);
      c.set('usuario', usuario);
    } catch {
      return c.json({ erro: 'Token inválido ou expirado' }, 401);
    }

    await next();
    return;
  });

  app.get('/config', (c) => {
    return c.json({
      tetoPadraoUsdc: deps.config.tetoPadraoUsdc,
      tetoMaximoUsdc: deps.config.tetoMaximoUsdc,
      rede: deps.config.rede,
      sellerUrl: deps.config.sellerUrl,
    });
  });

  app.post('/tarefas', async (c) => {
    let bodyBruto: unknown;
    try {
      bodyBruto = await c.req.json();
    } catch {
      return c.json({ erro: 'JSON inválido' }, 400);
    }

    const parsed = CriarTarefaBodySchema.safeParse(bodyBruto);
    if (!parsed.success) {
      return c.json(
        { erro: 'Entrada inválida', detalhes: parsed.error.issues.map((i) => i.message) },
        400,
      );
    }

    const tetoUsdc = parsed.data.opcoes?.tetoUsdc ?? deps.config.tetoPadraoUsdc;
    let tetoAtomico: bigint;
    try {
      tetoAtomico = usdcParaAtomico(tetoUsdc);
    } catch {
      return c.json({ erro: `tetoUsdc inválido: ${tetoUsdc}` }, 400);
    }

    if (tetoAtomico < 0n || tetoAtomico > tetoMaximoAtomico) {
      return c.json(
        {
          erro: `tetoUsdc fora do intervalo permitido (0 a ${deps.config.tetoMaximoUsdc} USDC)`,
        },
        400,
      );
    }

    const usuario = c.get('usuario');
    const tarefaId = randomUUID();

    await deps.repositorio.criar({
      tarefaId,
      donoSub: usuario.sub,
      pedido: parsed.data.pedido,
      tetoAtomico,
    });

    await deps.invocarWorker(tarefaId);

    return c.json(
      {
        tarefaId,
        status: 'PENDENTE',
        tetoUsdc,
      },
      202,
    );
  });

  app.get('/tarefas', async (c) => {
    const usuario = c.get('usuario');
    const lista = await deps.repositorio.listarPorDono(usuario.sub);
    return c.json({ tarefas: lista.map(serializarResumo) });
  });

  app.get('/tarefas/:id', async (c) => {
    const usuario = c.get('usuario');
    const id = c.req.param('id');
    const tarefa = await deps.repositorio.buscarPorId(id);
    if (tarefa?.donoSub !== usuario.sub) {
      return c.json({ erro: 'Tarefa não encontrada' }, 404);
    }
    return c.json(serializarDetalhes(tarefa));
  });

  return app;
}
