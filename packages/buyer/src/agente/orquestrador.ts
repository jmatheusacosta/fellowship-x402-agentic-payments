import { atomicoParaUsdc } from '@app/shared';
import type { LocalAccount } from 'viem';
import { criarFornecedoresConfiaveis } from '../fornecedores.js';
import type { EventoTarefa, RegistroEventos } from '../orcamento/eventos.js';
import type { LedgerOrcamento, SaldoOrcamento } from '../orcamento/ledger.js';
import { criarFetchPagador } from '../x402/cliente-pagador.js';
import { criarExecutorFerramentas, DEFINICOES_FERRAMENTAS } from './ferramentas.js';
import type { MensagemConversa, ModeloLinguagem, ResultadoFerramentaMsg } from './modelo.js';
import { PROMPT_SISTEMA } from './prompt.js';

export interface DependenciasOrquestrador {
  readonly modelo: ModeloLinguagem;
  readonly conta: LocalAccount;
  readonly sellerBaseUrl: string;
  readonly payToEsperado: `0x${string}`;
  readonly ledger: LedgerOrcamento;
  readonly eventos: RegistroEventos;
  readonly fetchImpl?: typeof fetch;
  readonly publicClient?: Parameters<typeof criarFetchPagador>[0]['publicClient'];
  readonly maxVoltas?: number;
  readonly timeoutMs?: number;
}

export interface ParametrosExecutarTarefa {
  readonly tarefaId: string;
  readonly pedido: string;
  readonly tetoAtomico: bigint;
  readonly deps: DependenciasOrquestrador;
}

export interface RegistroChamadaFerramenta {
  readonly volta: number;
  readonly nome: string;
  readonly entrada: Record<string, unknown>;
  readonly erro: boolean;
  readonly conteudo: unknown;
}

export interface ResultadoTarefa {
  readonly tarefaId: string;
  readonly resposta: string;
  readonly saldo: SaldoOrcamento;
  readonly totalGastoUsdc: string;
  readonly voltas: number;
  readonly interrompidaPorLimite: boolean;
  readonly ferramentasChamadas: readonly RegistroChamadaFerramenta[];
  readonly eventos: readonly EventoTarefa[];
}

function anexarResumoLedger(texto: string, saldo: SaldoOrcamento): string {
  const gasto = atomicoParaUsdc(saldo.gastoAtomico);
  const teto = atomicoParaUsdc(saldo.tetoAtomico);
  return `${texto.trim()}\n\nTotal gasto em USDC (ledger): ${gasto} USDC (teto da tarefa: ${teto} USDC).`;
}

/**
 * Executa o loop explícito do agente sobre a interface `ModeloLinguagem`,
 * mantendo o teto de gasto controlado exclusivamente pelo backend.
 */
export async function executarTarefa(params: ParametrosExecutarTarefa): Promise<ResultadoTarefa> {
  const { tarefaId, pedido, tetoAtomico, deps } = params;
  const maxVoltas = deps.maxVoltas ?? 8;
  const timeoutMs = deps.timeoutMs ?? 60_000;
  const inicioMs = Date.now();

  await deps.ledger.iniciar(tarefaId, tetoAtomico);
  await deps.eventos.registrar(tarefaId, 'TAREFA_CRIADA', {
    pedido,
    tetoAtomico: tetoAtomico.toString(),
  });

  const fornecedores = criarFornecedoresConfiaveis(deps.sellerBaseUrl, deps.payToEsperado);
  const fetchPago = criarFetchPagador({
    conta: deps.conta,
    ledger: deps.ledger,
    eventos: deps.eventos,
    tarefaId,
    fornecedores,
    ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    ...(deps.publicClient ? { publicClient: deps.publicClient } : {}),
  });

  const executarFerramenta = criarExecutorFerramentas({
    sellerBaseUrl: deps.sellerBaseUrl,
    ...(deps.fetchImpl ? { fetchGratuito: deps.fetchImpl } : {}),
    fetchPago,
    ledger: deps.ledger,
    eventos: deps.eventos,
    tarefaId,
  });

  const mensagens: MensagemConversa[] = [{ papel: 'user', texto: pedido }];
  const ferramentasChamadas: RegistroChamadaFerramenta[] = [];

  for (let volta = 1; volta <= maxVoltas; volta += 1) {
    if (Date.now() - inicioMs > timeoutMs) {
      await deps.eventos.registrar(tarefaId, 'ERRO', {
        motivo: 'TIMEOUT_EXCEDIDO',
        volta,
      });
      const saldo = await deps.ledger.saldo(tarefaId);
      return {
        tarefaId,
        resposta: anexarResumoLedger(
          'Não foi possível concluir a análise dentro do tempo limite configurado. Consulte os eventos registrados para ver os dados parciais obtidos.',
          saldo,
        ),
        saldo,
        totalGastoUsdc: atomicoParaUsdc(saldo.gastoAtomico),
        voltas: volta - 1,
        interrompidaPorLimite: true,
        ferramentasChamadas,
        eventos: await deps.eventos.listar(tarefaId),
      };
    }

    const respModelo = await deps.modelo.conversar({
      sistema: PROMPT_SISTEMA,
      mensagens,
      ferramentas: DEFINICOES_FERRAMENTAS,
    });

    if (respModelo.tipo === 'texto') {
      const saldo = await deps.ledger.saldo(tarefaId);
      const resposta = anexarResumoLedger(respModelo.texto, saldo);
      await deps.eventos.registrar(tarefaId, 'RESPOSTA_FINAL', {
        voltas: volta,
        gastoAtomico: saldo.gastoAtomico.toString(),
      });
      return {
        tarefaId,
        resposta,
        saldo,
        totalGastoUsdc: atomicoParaUsdc(saldo.gastoAtomico),
        voltas: volta,
        interrompidaPorLimite: false,
        ferramentasChamadas,
        eventos: await deps.eventos.listar(tarefaId),
      };
    }

    mensagens.push({
      papel: 'assistant',
      ...(respModelo.texto ? { texto: respModelo.texto } : {}),
      chamadasFerramentas: respModelo.chamadas,
    });

    const resultados: ResultadoFerramentaMsg[] = [];
    for (const chamada of respModelo.chamadas) {
      await deps.eventos.registrar(tarefaId, 'DECISAO_AGENTE', {
        volta,
        ferramenta: chamada.nome,
        entrada: chamada.entrada,
      });
      const res = await executarFerramenta(chamada.nome, chamada.entrada);
      ferramentasChamadas.push({
        volta,
        nome: chamada.nome,
        entrada: chamada.entrada,
        erro: res.erro,
        conteudo: res.conteudo,
      });
      resultados.push({
        toolUseId: chamada.id,
        conteudo: res.conteudo,
        erro: res.erro,
      });
    }

    mensagens.push({
      papel: 'user',
      resultadosFerramentas: resultados,
    });
  }

  await deps.eventos.registrar(tarefaId, 'ERRO', {
    motivo: 'LIMITE_VOLTAS_EXCEDIDO',
    maxVoltas,
  });
  const saldo = await deps.ledger.saldo(tarefaId);
  return {
    tarefaId,
    resposta: anexarResumoLedger(
      `A tarefa atingiu o limite máximo de ${String(maxVoltas)} voltas sem resposta final do modelo.`,
      saldo,
    ),
    saldo,
    totalGastoUsdc: atomicoParaUsdc(saldo.gastoAtomico),
    voltas: maxVoltas,
    interrompidaPorLimite: true,
    ferramentasChamadas,
    eventos: await deps.eventos.listar(tarefaId),
  };
}
