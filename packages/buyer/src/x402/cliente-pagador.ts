import { ExactEvmScheme } from '@x402/evm/exact/client';
import { toClientEvmSigner } from '@x402/evm';
import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { createPublicClient, http, type LocalAccount } from 'viem';
import { baseSepolia } from 'viem/chains';
import { REDE_BASE_SEPOLIA } from '@app/shared';
import { identificarFornecedor, type FornecedorConfiavel } from '../fornecedores.js';
import type { MotivoBloqueio, RegistroEventos } from '../orcamento/eventos.js';
import type { LedgerOrcamento } from '../orcamento/ledger.js';
import { validarRequisitos } from '../orcamento/validador.js';

export class ErroPagamentoBloqueado extends Error {
  readonly motivo: MotivoBloqueio;
  readonly detalhes: Record<string, unknown>;

  constructor(motivo: MotivoBloqueio, mensagem: string, detalhes: Record<string, unknown> = {}) {
    super(mensagem);
    this.name = 'ErroPagamentoBloqueado';
    this.motivo = motivo;
    this.detalhes = detalhes;
  }
}

export interface OpcoesFetchPagador {
  readonly conta: LocalAccount;
  readonly ledger: LedgerOrcamento;
  readonly eventos: RegistroEventos;
  readonly tarefaId: string;
  readonly fornecedores: readonly FornecedorConfiavel[];
  readonly fetchImpl?: typeof fetch;
  readonly publicClient?: Parameters<typeof toClientEvmSigner>[1];
}

interface ReservaAtiva {
  readonly reservaId: string;
  readonly fornecedorId: string;
  readonly valorAtomico: bigint;
}

function chaveFallback(req: {
  network: string;
  asset: string;
  payTo: string;
  amount: string;
}): string {
  return `${req.network}|${req.asset.toLowerCase()}|${req.payTo.toLowerCase()}|${req.amount}`;
}

/**
 * Cria um `fetch` compatível com x402 protegido por guarda de orçamento.
 *
 * Antes de qualquer assinatura criptográfica (`kms:Sign`), valida fornecedor,
 * rede, ativo, destinatário, teto e reserva atomicamente no ledger.
 */
export function criarFetchPagador(opcoes: OpcoesFetchPagador): typeof fetch {
  const { conta, ledger, eventos, tarefaId, fornecedores } = opcoes;
  const fetchBase = opcoes.fetchImpl ?? fetch;
  const publicClient =
    opcoes.publicClient ??
    createPublicClient({
      chain: baseSepolia,
      transport: http(),
    });

  const signer = toClientEvmSigner(conta, publicClient);
  const client = new x402Client().register(REDE_BASE_SEPOLIA, new ExactEvmScheme(signer));

  const reservasPorObjeto = new WeakMap<object, ReservaAtiva>();
  const reservasPorChave = new Map<string, ReservaAtiva[]>();
  const bloqueiosPorId = new Map<string, ErroPagamentoBloqueado>();
  let seqBloqueio = 0;

  const registrarBloqueio = (erro: ErroPagamentoBloqueado): string => {
    seqBloqueio += 1;
    const token = `[bloqueio:${String(seqBloqueio)}]`;
    bloqueiosPorId.set(token, erro);
    return `${erro.motivo} ${token}`;
  };

  const extrairBloqueio = (erro: unknown): ErroPagamentoBloqueado | undefined => {
    const mensagens: string[] = [];
    if (erro instanceof Error) {
      mensagens.push(erro.message);
      if (erro.cause instanceof Error) {
        mensagens.push(erro.cause.message);
      }
    }
    const texto = mensagens.join(' ');
    for (const [token, bloqueio] of bloqueiosPorId.entries()) {
      if (texto.includes(token)) {
        bloqueiosPorId.delete(token);
        return bloqueio;
      }
    }
    return undefined;
  };

  const registrarReserva = (
    req: {
      network: string;
      asset: string;
      payTo: string;
      amount: string;
    },
    reserva: ReservaAtiva,
  ): void => {
    reservasPorObjeto.set(req, reserva);
    const chave = chaveFallback(req);
    const fila = reservasPorChave.get(chave) ?? [];
    fila.push(reserva);
    reservasPorChave.set(chave, fila);
  };

  const consumirReserva = (req: {
    network: string;
    asset: string;
    payTo: string;
    amount: string;
  }): ReservaAtiva | undefined => {
    const porObj = reservasPorObjeto.get(req);
    const chave = chaveFallback(req);
    const fila = reservasPorChave.get(chave);

    if (porObj) {
      reservasPorObjeto.delete(req);
      if (fila) {
        const idx = fila.findIndex((item) => item.reservaId === porObj.reservaId);
        if (idx >= 0) {
          fila.splice(idx, 1);
        }
        if (fila.length === 0) {
          reservasPorChave.delete(chave);
        }
      }
      return porObj;
    }

    if (fila && fila.length > 0) {
      const primeiro = fila.shift();
      if (fila.length === 0) {
        reservasPorChave.delete(chave);
      }
      return primeiro;
    }

    return undefined;
  };

  client.onBeforePaymentCreation(async (ctx) => {
    const urlRecurso = ctx.paymentRequired.resource.url;
    const fornecedor = identificarFornecedor(fornecedores, urlRecurso);
    const validacao = validarRequisitos(ctx.selectedRequirements, fornecedor);

    if (!validacao.ok || !fornecedor) {
      const motivo = validacao.ok ? 'FORNECEDOR_DESCONHECIDO' : validacao.motivo;
      const detalhe = validacao.ok ? 'Fornecedor desconhecido' : validacao.detalhe;
      const erro = new ErroPagamentoBloqueado(motivo, detalhe, {
        url: urlRecurso,
        network: ctx.selectedRequirements.network,
        asset: ctx.selectedRequirements.asset,
        payTo: ctx.selectedRequirements.payTo,
        amount: ctx.selectedRequirements.amount,
      });
      await eventos.registrar(tarefaId, 'PAGAMENTO_BLOQUEADO', {
        motivo,
        mensagem: detalhe,
        url: urlRecurso,
      });
      return { abort: true, reason: registrarBloqueio(erro) };
    }

    const reservaRes = await ledger.reservar(tarefaId, fornecedor.id, validacao.valorAtomico);

    if (!reservaRes.ok) {
      const mensagem = `Pagamento bloqueado: ${reservaRes.motivo}`;
      const erro = new ErroPagamentoBloqueado(reservaRes.motivo, mensagem, {
        fornecedorId: fornecedor.id,
        valorAtomico: validacao.valorAtomico.toString(),
        url: urlRecurso,
      });
      await eventos.registrar(tarefaId, 'PAGAMENTO_BLOQUEADO', {
        motivo: reservaRes.motivo,
        fornecedorId: fornecedor.id,
        valorAtomico: validacao.valorAtomico.toString(),
        url: urlRecurso,
      });
      return { abort: true, reason: registrarBloqueio(erro) };
    }

    registrarReserva(ctx.selectedRequirements, {
      reservaId: reservaRes.reservaId,
      fornecedorId: fornecedor.id,
      valorAtomico: validacao.valorAtomico,
    });

    await eventos.registrar(tarefaId, 'PAGAMENTO_AUTORIZADO', {
      reservaId: reservaRes.reservaId,
      fornecedorId: fornecedor.id,
      valorAtomico: validacao.valorAtomico.toString(),
      url: urlRecurso,
    });

    return undefined;
  });

  client.onPaymentCreationFailure(async (ctx) => {
    const reserva = consumirReserva(ctx.selectedRequirements);
    if (!reserva) {
      return undefined;
    }

    await ledger.liberar(tarefaId, reserva.reservaId);
    await eventos.registrar(tarefaId, 'PAGAMENTO_FALHOU', {
      reservaId: reserva.reservaId,
      fornecedorId: reserva.fornecedorId,
      valorAtomico: reserva.valorAtomico.toString(),
      motivo: ctx.error.message,
    });

    return undefined;
  });

  client.onPaymentResponse(async (ctx) => {
    const reserva = consumirReserva(ctx.requirements);
    if (!reserva) {
      return undefined;
    }

    if (ctx.settleResponse?.success) {
      await ledger.confirmar(tarefaId, reserva.reservaId, ctx.settleResponse.transaction);
      await eventos.registrar(tarefaId, 'PAGAMENTO_CONFIRMADO', {
        reservaId: reserva.reservaId,
        fornecedorId: reserva.fornecedorId,
        valorAtomico: reserva.valorAtomico.toString(),
        txHash: ctx.settleResponse.transaction,
      });
    } else {
      await ledger.liberar(tarefaId, reserva.reservaId);
      await eventos.registrar(tarefaId, 'PAGAMENTO_FALHOU', {
        reservaId: reserva.reservaId,
        fornecedorId: reserva.fornecedorId,
        valorAtomico: reserva.valorAtomico.toString(),
        motivo: ctx.settleResponse?.errorReason ?? ctx.error?.message ?? 'liquidacao_falhou',
      });
    }

    return undefined;
  });

  const fetchWrapped = wrapFetchWithPayment(fetchBase, client);

  return async (input, init) => {
    try {
      return await fetchWrapped(input, init);
    } catch (erro) {
      const bloqueio = extrairBloqueio(erro);
      if (bloqueio) {
        throw bloqueio;
      }
      throw erro;
    }
  };
}
