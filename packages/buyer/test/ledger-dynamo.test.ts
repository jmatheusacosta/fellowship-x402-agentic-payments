import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  TransactionCanceledException,
  TransactWriteItemsCommand,
} from '@aws-sdk/client-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { LedgerOrcamentoDynamo, RegistroEventosDynamo } from '../src/orcamento/ledger-dynamo.js';

const ddbMock = mockClient(DynamoDBClient);
const TABELA = 'TarefasTeste';

describe('LedgerOrcamentoDynamo', () => {
  beforeEach(() => {
    ddbMock.reset();
  });

  it('inicia tarefa com ConditionExpression attribute_not_exists(PK)', async () => {
    ddbMock.on(PutItemCommand).resolves({});
    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);

    await ledger.iniciar('t1', 50_000n);

    const chamadas = ddbMock.commandCalls(PutItemCommand);
    expect(chamadas).toHaveLength(1);
    const input = chamadas[0]?.args[0].input;
    expect(input?.TableName).toBe(TABELA);
    expect(input?.ConditionExpression).toBe('attribute_not_exists(PK)');
    expect(input?.Item?.tetoAtomico?.N).toBe('50000');
    expect(input?.Item?.disponivelAtomico?.N).toBe('50000');
    expect(input?.Item?.status?.S).toBe('EXECUTANDO');
  });

  it('reserva com TransactWriteItemsCommand e ConditionExpression atômica', async () => {
    ddbMock.on(TransactWriteItemsCommand).resolves({});
    ddbMock.on(GetItemCommand).resolves({
      Item: {
        tetoAtomico: { N: '50000' },
        disponivelAtomico: { N: '20000' },
        reservadoAtomico: { N: '30000' },
        gastoAtomico: { N: '0' },
      },
    });
    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);

    const res = await ledger.reservar('t1', 'seller-loja', 30_000n, 'res-1');

    expect(res).toEqual({
      ok: true,
      reservaId: 'res-1',
      valorAtomico: 30_000n,
      saldo: {
        tetoAtomico: 50_000n,
        disponivelAtomico: 20_000n,
        reservadoAtomico: 30_000n,
        gastoAtomico: 0n,
      },
    });
    const chamadas = ddbMock.commandCalls(TransactWriteItemsCommand);
    expect(chamadas).toHaveLength(1);
    const itens = chamadas[0]?.args[0].input.TransactItems ?? [];
    expect(itens).toHaveLength(2);
    expect(itens[0]?.Update?.ConditionExpression).toBe(
      'disponivelAtomico >= :v AND #status = :executando',
    );
    expect(itens[0]?.Update?.ExpressionAttributeValues?.[':v']?.N).toBe('30000');
    expect(itens[1]?.Put?.Item?.SK?.S).toBe('RESERVA#res-1');
    expect(itens[1]?.Put?.Item?.estado?.S).toBe('PENDENTE');
  });

  it('retorna TETO_INSUFICIENTE quando TransactWriteItems falha por condição com teto > 0', async () => {
    ddbMock.on(TransactWriteItemsCommand).rejects(
      new TransactionCanceledException({
        message: 'Condition failed',
        $metadata: {},
      }),
    );
    ddbMock.on(GetItemCommand).resolves({
      Item: {
        tetoAtomico: { N: '30000' },
        disponivelAtomico: { N: '10000' },
        reservadoAtomico: { N: '0' },
        gastoAtomico: { N: '20000' },
      },
    });

    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    const res = await ledger.reservar('t1', 'seller-frete', 20_000n);

    expect(res).toEqual({
      ok: false,
      motivo: 'TETO_INSUFICIENTE',
      saldo: {
        tetoAtomico: 30_000n,
        disponivelAtomico: 10_000n,
        reservadoAtomico: 0n,
        gastoAtomico: 20_000n,
      },
    });
  });

  it('retorna COMPRAS_DESATIVADAS quando teto é zero', async () => {
    ddbMock.on(TransactWriteItemsCommand).rejects(
      new TransactionCanceledException({
        message: 'Condition failed',
        $metadata: {},
      }),
    );
    ddbMock.on(GetItemCommand).resolves({
      Item: {
        tetoAtomico: { N: '0' },
        disponivelAtomico: { N: '0' },
        reservadoAtomico: { N: '0' },
        gastoAtomico: { N: '0' },
      },
    });

    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    const res = await ledger.reservar('t1', 'seller-frete', 10_000n);

    expect(res).toEqual({
      ok: false,
      motivo: 'COMPRAS_DESATIVADAS',
      saldo: {
        tetoAtomico: 0n,
        disponivelAtomico: 0n,
        reservadoAtomico: 0n,
        gastoAtomico: 0n,
      },
    });
  });

  it('confirma reserva atualizando gastoAtomico e txHash em transação', async () => {
    ddbMock
      .on(GetItemCommand)
      .resolvesOnce({
        Item: { valorAtomico: { N: '30000' } },
      })
      .resolvesOnce({
        Item: {
          tetoAtomico: { N: '50000' },
          disponivelAtomico: { N: '20000' },
          reservadoAtomico: { N: '0' },
          gastoAtomico: { N: '30000' },
        },
      });
    ddbMock.on(TransactWriteItemsCommand).resolves({});

    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    await ledger.confirmar('t1', 'res-1', '0xabc');

    const chamadas = ddbMock.commandCalls(TransactWriteItemsCommand);
    expect(chamadas).toHaveLength(1);
    const itens = chamadas[0]?.args[0].input.TransactItems ?? [];
    expect(itens[0]?.Update?.ExpressionAttributeValues?.[':confirmada']?.S).toBe('CONFIRMADA');
    expect(itens[0]?.Update?.ExpressionAttributeValues?.[':txHash']?.S).toBe('0xabc');
    expect(itens[1]?.Update?.UpdateExpression).toContain(
      'reservadoAtomico = reservadoAtomico - :v, gastoAtomico = gastoAtomico + :v',
    );
  });

  it('libera reserva devolvendo valor para disponivelAtomico', async () => {
    ddbMock
      .on(GetItemCommand)
      .resolvesOnce({
        Item: { valorAtomico: { N: '20000' } },
      })
      .resolvesOnce({
        Item: {
          tetoAtomico: { N: '50000' },
          disponivelAtomico: { N: '50000' },
          reservadoAtomico: { N: '0' },
          gastoAtomico: { N: '0' },
        },
      });
    ddbMock.on(TransactWriteItemsCommand).resolves({});

    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    await ledger.liberar('t1', 'res-2');

    const chamadas = ddbMock.commandCalls(TransactWriteItemsCommand);
    expect(chamadas).toHaveLength(1);
    const itens = chamadas[0]?.args[0].input.TransactItems ?? [];
    expect(itens[0]?.Update?.ExpressionAttributeValues?.[':liberada']?.S).toBe('LIBERADA');
    expect(itens[1]?.Update?.UpdateExpression).toContain(
      'reservadoAtomico = reservadoAtomico - :v, disponivelAtomico = disponivelAtomico + :v',
    );
  });

  it('rejeita teto negativo, reserva não positiva e erros não relacionados a condição', async () => {
    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    await expect(ledger.iniciar('t-neg', -1n)).rejects.toThrow('negativo');
    await expect(ledger.reservar('t-neg', 'seller', 0n)).rejects.toThrow('positivo');

    ddbMock.on(TransactWriteItemsCommand).rejects(new Error('DynamoDB indisponível'));
    await expect(ledger.reservar('t1', 'seller', 1000n)).rejects.toThrow('DynamoDB indisponível');

    ddbMock.on(GetItemCommand).resolves({ Item: undefined });
    await expect(ledger.saldo('t-inexistente')).rejects.toThrow('Tarefa não encontrada');
    await expect(ledger.confirmar('t1', 'res-inexistente', '0x1')).rejects.toThrow(
      'Reserva não encontrada',
    );

    ddbMock.on(GetItemCommand).resolves({ Item: { tetoAtomico: { S: 'invalido' } } });
    await expect(ledger.saldo('t-invalido')).rejects.toThrow('Atributo numérico ausente');
  });

  it('trata ConditionalCheckFailedException como erro de condição', async () => {
    const erroCond = new Error('Cond falhou');
    erroCond.name = 'ConditionalCheckFailedException';
    ddbMock.on(TransactWriteItemsCommand).rejects(erroCond);
    ddbMock.on(GetItemCommand).resolves({
      Item: {
        tetoAtomico: { N: '10000' },
        disponivelAtomico: { N: '0' },
        reservadoAtomico: { N: '10000' },
        gastoAtomico: { N: '0' },
      },
    });

    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    const res = await ledger.reservar('t1', 'seller', 5000n);
    expect(res.ok).toBe(false);
  });
});

describe('RegistroEventosDynamo', () => {
  beforeEach(() => {
    ddbMock.reset();
  });

  it('grava e lista eventos ordenados por SK', async () => {
    ddbMock.on(PutItemCommand).resolves({});
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          tipo: { S: 'PAGAMENTO_BLOQUEADO' },
          timestamp: { S: '2026-12-12T00:00:00.000Z' },
          detalhesJson: { S: '{"motivo":"TETO_INSUFICIENTE"}' },
        },
      ],
    });

    const registro = new RegistroEventosDynamo(new DynamoDBClient({}), TABELA);
    await registro.registrar('t1', 'PAGAMENTO_BLOQUEADO', { motivo: 'TETO_INSUFICIENTE' });
    const eventos = await registro.listar('t1');

    expect(ddbMock.commandCalls(PutItemCommand)).toHaveLength(1);
    expect(eventos).toEqual([
      {
        tipo: 'PAGAMENTO_BLOQUEADO',
        timestamp: '2026-12-12T00:00:00.000Z',
        detalhes: { motivo: 'TETO_INSUFICIENTE' },
      },
    ]);
  });
});
