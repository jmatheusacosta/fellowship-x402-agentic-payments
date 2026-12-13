import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { KMSClient } from '@aws-sdk/client-kms';
import { createPublicClient, http, type LocalAccount } from 'viem';
import { baseSepolia } from 'viem/chains';
import { BedrockModelo, type ModeloLinguagem } from '../agente/modelo.js';
import { executarTarefa } from '../agente/orquestrador.js';
import type { RepositorioTarefas } from '../api/repositorio.js';
import { RepositorioTarefasDynamo } from '../api/repositorio.js';
import { criarContaKms } from '../carteira/kms-signer.js';
import type { RegistroEventos } from '../orcamento/eventos.js';
import type { LedgerOrcamento } from '../orcamento/ledger.js';
import { LedgerOrcamentoDynamo, RegistroEventosDynamo } from '../orcamento/ledger-dynamo.js';

export interface EventoWorker {
  readonly tarefaId: string;
}

export interface DependenciasWorker {
  readonly repositorio: RepositorioTarefas;
  readonly ledger: LedgerOrcamento;
  readonly eventos: RegistroEventos;
  readonly modelo: ModeloLinguagem;
  readonly conta: LocalAccount;
  readonly sellerBaseUrl: string;
  readonly payToEsperado: `0x${string}`;
  readonly fetchImpl?: typeof fetch;
  readonly publicClient?: Parameters<typeof executarTarefa>[0]['deps']['publicClient'];
}

function exigirEnv(nome: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${nome}`);
  }
  return valor;
}

/**
 * Executa uma tarefa pendente no worker, lendo pedido e teto exclusivamente do repositório.
 */
export async function processarEventoWorker(
  evento: EventoWorker,
  deps: DependenciasWorker,
): Promise<{ tarefaId: string; status: 'CONCLUIDA' | 'FALHOU' }> {
  if (!evento.tarefaId) {
    throw new Error('Evento inválido: tarefaId ausente');
  }

  const tarefa = await deps.repositorio.buscarPorId(evento.tarefaId);
  if (!tarefa) {
    throw new Error(`Tarefa não encontrada: ${evento.tarefaId}`);
  }

  try {
    const resultado = await executarTarefa({
      tarefaId: tarefa.tarefaId,
      pedido: tarefa.pedido,
      tetoAtomico: tarefa.tetoAtomico,
      deps: {
        modelo: deps.modelo,
        conta: deps.conta,
        sellerBaseUrl: deps.sellerBaseUrl,
        payToEsperado: deps.payToEsperado,
        ledger: deps.ledger,
        eventos: deps.eventos,
        ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
        ...(deps.publicClient ? { publicClient: deps.publicClient } : {}),
      },
    });
    await deps.repositorio.concluir(tarefa.tarefaId, resultado.resposta);
    return { tarefaId: tarefa.tarefaId, status: 'CONCLUIDA' };
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Erro inesperado no worker';
    await deps.repositorio.falhar(tarefa.tarefaId, mensagem);
    return { tarefaId: tarefa.tarefaId, status: 'FALHOU' };
  }
}

export async function handler(evento: EventoWorker): Promise<{
  tarefaId: string;
  status: 'CONCLUIDA' | 'FALHOU';
}> {
  const regiao = process.env.AWS_REGION ?? 'us-east-1';
  const tableName = exigirEnv('TAREFAS_TABLE_NAME');
  const sellerBaseUrl = exigirEnv('SELLER_API_URL');
  const payToEsperado = exigirEnv('SELLER_PAY_TO') as `0x${string}`;
  const keyId = process.env.BUYER_KMS_KEY_ID ?? 'alias/buyer-carteira';
  const modelId = process.env.BEDROCK_MODEL_ID;

  const ddbClient = new DynamoDBClient({ region: regiao });
  const kms = new KMSClient({ region: regiao });
  const conta = await criarContaKms({ kms, keyId });
  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(process.env.BASE_SEPOLIA_RPC_URL),
  });

  return processarEventoWorker(evento, {
    repositorio: new RepositorioTarefasDynamo(ddbClient, tableName),
    ledger: new LedgerOrcamentoDynamo(ddbClient, tableName),
    eventos: new RegistroEventosDynamo(ddbClient, tableName),
    modelo: new BedrockModelo({
      region: regiao,
      ...(modelId ? { modelId } : {}),
    }),
    conta,
    sellerBaseUrl,
    payToEsperado,
    publicClient,
  });
}
