import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  UpdateItemCommand,
} from '@aws-sdk/client-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { RepositorioTarefasDynamo } from '../src/api/repositorio.js';
import { LedgerOrcamentoDynamo } from '../src/orcamento/ledger-dynamo.js';

const ddbMock = mockClient(DynamoDBClient);
const TABELA = 'TarefasTeste';

describe('RepositorioTarefasDynamo', () => {
  beforeEach(() => {
    ddbMock.reset();
  });

  it('cria tarefa com GSI1 e grava evento TAREFA_CRIADA', async () => {
    ddbMock.on(PutItemCommand).resolves({});
    const repo = new RepositorioTarefasDynamo(new DynamoDBClient({}), TABELA);

    const criada = await repo.criar({
      tarefaId: 't-100',
      donoSub: 'user-1',
      pedido: 'Comprar fone',
      tetoAtomico: 50_000n,
    });

    expect(criada.status).toBe('PENDENTE');
    expect(criada.tetoUsdc).toBe('0.05');
    const puts = ddbMock.commandCalls(PutItemCommand);
    expect(puts).toHaveLength(2);
    expect(puts[0]?.args[0].input.Item?.GSI1PK?.S).toBe('DONO#user-1');
    expect(puts[1]?.args[0].input.Item?.tipo?.S).toBe('TAREFA_CRIADA');
  });

  it('lista tarefas por dono usando GSI1 e busca detalhes por ID', async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          PK: { S: 'TAREFA#t-1' },
          donoSub: { S: 'user-1' },
          pedido: { S: 'Fone' },
          status: { S: 'CONCLUIDA' },
          tetoAtomico: { N: '50000' },
          disponivelAtomico: { N: '0' },
          reservadoAtomico: { N: '0' },
          gastoAtomico: { N: '50000' },
          resposta: { S: 'Loja A vence' },
          criadoEm: { S: '2026-12-13T00:00:00Z' },
          atualizadoEm: { S: '2026-12-13T00:01:00Z' },
        },
      ],
    });
    ddbMock.on(GetItemCommand).resolves({
      Item: {
        PK: { S: 'TAREFA#t-1' },
        donoSub: { S: 'user-1' },
        pedido: { S: 'Fone' },
        status: { S: 'CONCLUIDA' },
        tetoAtomico: { N: '50000' },
        disponivelAtomico: { N: '0' },
        reservadoAtomico: { N: '0' },
        gastoAtomico: { N: '50000' },
        resposta: { S: 'Loja A vence' },
        criadoEm: { S: '2026-12-13T00:00:00Z' },
        atualizadoEm: { S: '2026-12-13T00:01:00Z' },
      },
    });

    const repo = new RepositorioTarefasDynamo(new DynamoDBClient({}), TABELA);
    const lista = await repo.listarPorDono('user-1');
    expect(lista).toHaveLength(1);
    expect(lista[0]?.gastoUsdc).toBe('0.05');

    const detalhe = await repo.buscarPorId('t-1');
    expect(detalhe?.resposta).toBe('Loja A vence');

    ddbMock.on(GetItemCommand).resolves({ Item: undefined });
    expect(await repo.buscarPorId('nao-existe')).toBeUndefined();
  });

  it('atualiza status para CONCLUIDA e FALHOU', async () => {
    ddbMock.on(UpdateItemCommand).resolves({});
    const repo = new RepositorioTarefasDynamo(new DynamoDBClient({}), TABELA);

    await repo.concluir('t-1', 'OK');
    await repo.falhar('t-2', 'Erro');

    const updates = ddbMock.commandCalls(UpdateItemCommand);
    expect(updates).toHaveLength(2);
    expect(updates[0]?.args[0].input.ExpressionAttributeValues?.[':status']?.S).toBe('CONCLUIDA');
    expect(updates[1]?.args[0].input.ExpressionAttributeValues?.[':status']?.S).toBe('FALHOU');
  });

  it('transiciona tarefa PENDENTE para EXECUTANDO no LedgerOrcamentoDynamo.iniciar', async () => {
    ddbMock.on(PutItemCommand).rejects(
      new ConditionalCheckFailedException({
        message: 'Exists',
        $metadata: {},
      }),
    );
    ddbMock.on(UpdateItemCommand).resolves({});
    ddbMock.on(GetItemCommand).resolves({
      Item: {
        tetoAtomico: { N: '50000' },
        disponivelAtomico: { N: '50000' },
        reservadoAtomico: { N: '0' },
        gastoAtomico: { N: '0' },
      },
    });

    const ledger = new LedgerOrcamentoDynamo(new DynamoDBClient({}), TABELA);
    const saldo = await ledger.iniciar('t-1', 50_000n);
    expect(saldo.tetoAtomico).toBe(50_000n);
    expect(ddbMock.commandCalls(UpdateItemCommand)).toHaveLength(1);
  });
});
