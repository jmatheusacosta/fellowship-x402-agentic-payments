import { randomUUID } from 'node:crypto';
import {
  ConditionalCheckFailedException,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  TransactionCanceledException,
  TransactWriteItemsCommand,
  UpdateItemCommand,
  type AttributeValue,
  type DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import type { EventoTarefa, RegistroEventos, TipoEventoTarefa } from './eventos.js';
import type { LedgerOrcamento, ResultadoReserva, SaldoOrcamento } from './ledger.js';

function pkTarefa(tarefaId: string): AttributeValue {
  return { S: `TAREFA#${tarefaId}` };
}

function lerBigInt(item: Record<string, AttributeValue>, campo: string): bigint {
  const valor = item[campo]?.N;
  if (valor === undefined) {
    throw new Error(`Atributo numérico ausente no DynamoDB: ${campo}`);
  }
  return BigInt(valor);
}

function erroDeCondicao(erro: unknown): boolean {
  if (
    erro instanceof TransactionCanceledException ||
    erro instanceof ConditionalCheckFailedException
  ) {
    return true;
  }
  if (erro instanceof Error) {
    return (
      erro.name === 'TransactionCanceledException' ||
      erro.name === 'ConditionalCheckFailedException'
    );
  }
  return false;
}

/**
 * Implementação do ledger de orçamento sobre DynamoDB (single-table `Tarefas`)
 * utilizando `TransactWriteItems` e `ConditionExpression` atômica.
 */
export class LedgerOrcamentoDynamo implements LedgerOrcamento {
  constructor(
    private readonly client: DynamoDBClient,
    private readonly tableName: string,
  ) {}

  async iniciar(tarefaId: string, tetoAtomico: bigint): Promise<SaldoOrcamento> {
    if (tetoAtomico < 0n) {
      throw new Error('Teto de orçamento não pode ser negativo');
    }
    const agora = new Date().toISOString();
    try {
      await this.client.send(
        new PutItemCommand({
          TableName: this.tableName,
          Item: {
            PK: pkTarefa(tarefaId),
            SK: { S: 'META' },
            status: { S: 'EXECUTANDO' },
            tetoAtomico: { N: tetoAtomico.toString() },
            disponivelAtomico: { N: tetoAtomico.toString() },
            reservadoAtomico: { N: '0' },
            gastoAtomico: { N: '0' },
            criadoEm: { S: agora },
            atualizadoEm: { S: agora },
          },
          ConditionExpression: 'attribute_not_exists(PK)',
        }),
      );
      return {
        tetoAtomico,
        disponivelAtomico: tetoAtomico,
        reservadoAtomico: 0n,
        gastoAtomico: 0n,
      };
    } catch (erro) {
      if (erroDeCondicao(erro)) {
        await this.client.send(
          new UpdateItemCommand({
            TableName: this.tableName,
            Key: { PK: pkTarefa(tarefaId), SK: { S: 'META' } },
            UpdateExpression: 'SET #status = :executando, atualizadoEm = :agora',
            ConditionExpression: '#status = :pendente AND tetoAtomico = :teto',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':executando': { S: 'EXECUTANDO' },
              ':pendente': { S: 'PENDENTE' },
              ':teto': { N: tetoAtomico.toString() },
              ':agora': { S: agora },
            },
          }),
        );
        return this.saldo(tarefaId);
      }
      throw erro;
    }
  }

  async reservar(
    tarefaId: string,
    fornecedorId: string,
    valorAtomico: bigint,
    reservaId?: string,
  ): Promise<ResultadoReserva> {
    if (valorAtomico <= 0n) {
      throw new Error('Valor de reserva deve ser positivo');
    }

    const id = reservaId ?? randomUUID();
    const agora = new Date().toISOString();

    try {
      await this.client.send(
        new TransactWriteItemsCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: pkTarefa(tarefaId), SK: { S: 'META' } },
                UpdateExpression:
                  'SET disponivelAtomico = disponivelAtomico - :v, reservadoAtomico = reservadoAtomico + :v, atualizadoEm = :agora',
                ConditionExpression: 'disponivelAtomico >= :v AND #status = :executando',
                ExpressionAttributeNames: { '#status': 'status' },
                ExpressionAttributeValues: {
                  ':v': { N: valorAtomico.toString() },
                  ':agora': { S: agora },
                  ':executando': { S: 'EXECUTANDO' },
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  PK: pkTarefa(tarefaId),
                  SK: { S: `RESERVA#${id}` },
                  fornecedorId: { S: fornecedorId },
                  valorAtomico: { N: valorAtomico.toString() },
                  estado: { S: 'PENDENTE' },
                  criadoEm: { S: agora },
                  atualizadoEm: { S: agora },
                },
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
          ],
        }),
      );

      const saldo = await this.saldo(tarefaId);
      return { ok: true, reservaId: id, valorAtomico, saldo };
    } catch (erro) {
      if (erroDeCondicao(erro)) {
        const atual = await this.saldo(tarefaId);
        return {
          ok: false,
          motivo: atual.tetoAtomico === 0n ? 'COMPRAS_DESATIVADAS' : 'TETO_INSUFICIENTE',
          saldo: atual,
        };
      }
      throw erro;
    }
  }

  async confirmar(tarefaId: string, reservaId: string, txHash: string): Promise<SaldoOrcamento> {
    const valorAtomico = await this.obterValorReserva(tarefaId, reservaId);
    const agora = new Date().toISOString();

    await this.client.send(
      new TransactWriteItemsCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: pkTarefa(tarefaId), SK: { S: `RESERVA#${reservaId}` } },
              UpdateExpression: 'SET estado = :confirmada, txHash = :txHash, atualizadoEm = :agora',
              ConditionExpression: 'estado = :pendente',
              ExpressionAttributeValues: {
                ':confirmada': { S: 'CONFIRMADA' },
                ':pendente': { S: 'PENDENTE' },
                ':txHash': { S: txHash },
                ':agora': { S: agora },
              },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: pkTarefa(tarefaId), SK: { S: 'META' } },
              UpdateExpression:
                'SET reservadoAtomico = reservadoAtomico - :v, gastoAtomico = gastoAtomico + :v, atualizadoEm = :agora',
              ConditionExpression: 'reservadoAtomico >= :v',
              ExpressionAttributeValues: {
                ':v': { N: valorAtomico.toString() },
                ':agora': { S: agora },
              },
            },
          },
        ],
      }),
    );
    return this.saldo(tarefaId);
  }

  async liberar(tarefaId: string, reservaId: string): Promise<SaldoOrcamento> {
    const valorAtomico = await this.obterValorReserva(tarefaId, reservaId);
    const agora = new Date().toISOString();

    await this.client.send(
      new TransactWriteItemsCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: pkTarefa(tarefaId), SK: { S: `RESERVA#${reservaId}` } },
              UpdateExpression: 'SET estado = :liberada, atualizadoEm = :agora',
              ConditionExpression: 'estado = :pendente',
              ExpressionAttributeValues: {
                ':liberada': { S: 'LIBERADA' },
                ':pendente': { S: 'PENDENTE' },
                ':agora': { S: agora },
              },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: pkTarefa(tarefaId), SK: { S: 'META' } },
              UpdateExpression:
                'SET reservadoAtomico = reservadoAtomico - :v, disponivelAtomico = disponivelAtomico + :v, atualizadoEm = :agora',
              ConditionExpression: 'reservadoAtomico >= :v',
              ExpressionAttributeValues: {
                ':v': { N: valorAtomico.toString() },
                ':agora': { S: agora },
              },
            },
          },
        ],
      }),
    );
    return this.saldo(tarefaId);
  }

  async saldo(tarefaId: string): Promise<SaldoOrcamento> {
    const resp = await this.client.send(
      new GetItemCommand({
        TableName: this.tableName,
        Key: { PK: pkTarefa(tarefaId), SK: { S: 'META' } },
        ConsistentRead: true,
      }),
    );

    if (!resp.Item) {
      throw new Error(`Tarefa não encontrada no ledger: ${tarefaId}`);
    }

    return {
      tetoAtomico: lerBigInt(resp.Item, 'tetoAtomico'),
      disponivelAtomico: lerBigInt(resp.Item, 'disponivelAtomico'),
      reservadoAtomico: lerBigInt(resp.Item, 'reservadoAtomico'),
      gastoAtomico: lerBigInt(resp.Item, 'gastoAtomico'),
    };
  }

  private async obterValorReserva(tarefaId: string, reservaId: string): Promise<bigint> {
    const resp = await this.client.send(
      new GetItemCommand({
        TableName: this.tableName,
        Key: { PK: pkTarefa(tarefaId), SK: { S: `RESERVA#${reservaId}` } },
        ConsistentRead: true,
      }),
    );

    if (!resp.Item) {
      throw new Error(`Reserva não encontrada: ${reservaId}`);
    }

    return lerBigInt(resp.Item, 'valorAtomico');
  }
}

/**
 * Registro de eventos de auditoria persistido na tabela `Tarefas` do DynamoDB.
 */
export class RegistroEventosDynamo implements RegistroEventos {
  private seq = 0;

  constructor(
    private readonly client: DynamoDBClient,
    private readonly tableName: string,
  ) {}

  async registrar(
    tarefaId: string,
    tipo: TipoEventoTarefa,
    detalhes: Record<string, unknown>,
  ): Promise<void> {
    this.seq += 1;
    const timestamp = new Date().toISOString();
    const seqStr = String(this.seq).padStart(6, '0');

    await this.client.send(
      new PutItemCommand({
        TableName: this.tableName,
        Item: {
          PK: pkTarefa(tarefaId),
          SK: { S: `EVENTO#${timestamp}#${seqStr}` },
          tipo: { S: tipo },
          timestamp: { S: timestamp },
          detalhesJson: { S: JSON.stringify(detalhes) },
        },
      }),
    );
  }

  async listar(tarefaId: string): Promise<EventoTarefa[]> {
    const resp = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefixo)',
        ExpressionAttributeValues: {
          ':pk': pkTarefa(tarefaId),
          ':prefixo': { S: 'EVENTO#' },
        },
        ScanIndexForward: true,
      }),
    );

    return (resp.Items ?? []).map((item) => {
      const tipo = (item.tipo?.S ?? 'ERRO') as TipoEventoTarefa;
      const timestamp = item.timestamp?.S ?? '';
      const rawDetalhes = item.detalhesJson?.S ?? '{}';
      const detalhes = JSON.parse(rawDetalhes) as Record<string, unknown>;
      return { tipo, timestamp, detalhes };
    });
  }
}
