import {
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  UpdateItemCommand,
  type AttributeValue,
  type DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import { atomicoParaUsdc } from '@app/shared';
import { type EventoTarefa, RegistroEventosMemoria } from '../orcamento/eventos.js';
import { RegistroEventosDynamo } from '../orcamento/ledger-dynamo.js';

export type StatusTarefa = 'PENDENTE' | 'EXECUTANDO' | 'CONCLUIDA' | 'FALHOU';

export interface ResumoTarefa {
  readonly tarefaId: string;
  readonly donoSub: string;
  readonly pedido: string;
  readonly status: StatusTarefa;
  readonly tetoAtomico: bigint;
  readonly disponivelAtomico: bigint;
  readonly reservadoAtomico: bigint;
  readonly gastoAtomico: bigint;
  readonly tetoUsdc: string;
  readonly gastoUsdc: string;
  readonly resposta?: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
}

export interface DetalhesTarefa extends ResumoTarefa {
  readonly eventos: readonly EventoTarefa[];
}

export interface EntradaCriarTarefa {
  readonly tarefaId: string;
  readonly donoSub: string;
  readonly pedido: string;
  readonly tetoAtomico: bigint;
}

export interface RepositorioTarefas {
  criar(entrada: EntradaCriarTarefa): Promise<ResumoTarefa>;
  listarPorDono(donoSub: string): Promise<ResumoTarefa[]>;
  buscarPorId(tarefaId: string): Promise<DetalhesTarefa | undefined>;
  concluir(tarefaId: string, resposta: string): Promise<void>;
  falhar(tarefaId: string, erro: string): Promise<void>;
}

function lerNumero(item: Record<string, AttributeValue>, campo: string): bigint {
  return BigInt(item[campo]?.N ?? '0');
}

function mapearMeta(item: Record<string, AttributeValue>): ResumoTarefa {
  const pk = item.PK?.S ?? '';
  const tarefaId = pk.startsWith('TAREFA#') ? pk.slice('TAREFA#'.length) : pk;
  const tetoAtomico = lerNumero(item, 'tetoAtomico');
  const gastoAtomico = lerNumero(item, 'gastoAtomico');
  const resposta = item.resposta?.S;

  return {
    tarefaId,
    donoSub: item.donoSub?.S ?? '',
    pedido: item.pedido?.S ?? '',
    status: (item.status?.S ?? 'PENDENTE') as StatusTarefa,
    tetoAtomico,
    disponivelAtomico: lerNumero(item, 'disponivelAtomico'),
    reservadoAtomico: lerNumero(item, 'reservadoAtomico'),
    gastoAtomico,
    tetoUsdc: atomicoParaUsdc(tetoAtomico),
    gastoUsdc: atomicoParaUsdc(gastoAtomico),
    ...(resposta !== undefined ? { resposta } : {}),
    criadoEm: item.criadoEm?.S ?? '',
    atualizadoEm: item.atualizadoEm?.S ?? '',
  };
}

/**
 * Repositório de tarefas persistido na tabela single-table `Tarefas` do DynamoDB.
 */
export class RepositorioTarefasDynamo implements RepositorioTarefas {
  private readonly eventos: RegistroEventosDynamo;

  constructor(
    private readonly client: DynamoDBClient,
    private readonly tableName: string,
  ) {
    this.eventos = new RegistroEventosDynamo(client, tableName);
  }

  async criar(entrada: EntradaCriarTarefa): Promise<ResumoTarefa> {
    const agora = new Date().toISOString();
    const pk = `TAREFA#${entrada.tarefaId}`;

    await this.client.send(
      new PutItemCommand({
        TableName: this.tableName,
        Item: {
          PK: { S: pk },
          SK: { S: 'META' },
          donoSub: { S: entrada.donoSub },
          pedido: { S: entrada.pedido },
          status: { S: 'PENDENTE' },
          tetoAtomico: { N: entrada.tetoAtomico.toString() },
          disponivelAtomico: { N: entrada.tetoAtomico.toString() },
          reservadoAtomico: { N: '0' },
          gastoAtomico: { N: '0' },
          criadoEm: { S: agora },
          atualizadoEm: { S: agora },
          GSI1PK: { S: `DONO#${entrada.donoSub}` },
          GSI1SK: { S: agora },
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      }),
    );

    await this.eventos.registrar(entrada.tarefaId, 'TAREFA_CRIADA', {
      pedido: entrada.pedido,
      tetoAtomico: entrada.tetoAtomico.toString(),
      donoSub: entrada.donoSub,
    });

    return {
      tarefaId: entrada.tarefaId,
      donoSub: entrada.donoSub,
      pedido: entrada.pedido,
      status: 'PENDENTE',
      tetoAtomico: entrada.tetoAtomico,
      disponivelAtomico: entrada.tetoAtomico,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
      tetoUsdc: atomicoParaUsdc(entrada.tetoAtomico),
      gastoUsdc: '0',
      criadoEm: agora,
      atualizadoEm: agora,
    };
  }

  async listarPorDono(donoSub: string): Promise<ResumoTarefa[]> {
    const resp = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk',
        ExpressionAttributeValues: {
          ':pk': { S: `DONO#${donoSub}` },
        },
        ScanIndexForward: false,
      }),
    );

    return (resp.Items ?? []).map(mapearMeta);
  }

  async buscarPorId(tarefaId: string): Promise<DetalhesTarefa | undefined> {
    const resp = await this.client.send(
      new GetItemCommand({
        TableName: this.tableName,
        Key: {
          PK: { S: `TAREFA#${tarefaId}` },
          SK: { S: 'META' },
        },
        ConsistentRead: true,
      }),
    );

    if (!resp.Item) {
      return undefined;
    }

    const meta = mapearMeta(resp.Item);
    const eventos = await this.eventos.listar(tarefaId);
    return { ...meta, eventos };
  }

  async concluir(tarefaId: string, resposta: string): Promise<void> {
    await this.client.send(
      new UpdateItemCommand({
        TableName: this.tableName,
        Key: { PK: { S: `TAREFA#${tarefaId}` }, SK: { S: 'META' } },
        UpdateExpression: 'SET #status = :status, resposta = :resposta, atualizadoEm = :agora',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':status': { S: 'CONCLUIDA' },
          ':resposta': { S: resposta },
          ':agora': { S: new Date().toISOString() },
        },
      }),
    );
  }

  async falhar(tarefaId: string, erro: string): Promise<void> {
    await this.client.send(
      new UpdateItemCommand({
        TableName: this.tableName,
        Key: { PK: { S: `TAREFA#${tarefaId}` }, SK: { S: 'META' } },
        UpdateExpression: 'SET #status = :status, resposta = :erro, atualizadoEm = :agora',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':status': { S: 'FALHOU' },
          ':erro': { S: erro },
          ':agora': { S: new Date().toISOString() },
        },
      }),
    );
  }
}

/**
 * Implementação em memória do repositório de tarefas para testes unitários da API.
 */
export class RepositorioTarefasMemoria implements RepositorioTarefas {
  private readonly tarefas = new Map<string, ResumoTarefa>();
  readonly eventos = new RegistroEventosMemoria();

  async criar(entrada: EntradaCriarTarefa): Promise<ResumoTarefa> {
    if (this.tarefas.has(entrada.tarefaId)) {
      throw new Error(`Tarefa já existe: ${entrada.tarefaId}`);
    }
    const agora = new Date().toISOString();
    const resumo: ResumoTarefa = {
      tarefaId: entrada.tarefaId,
      donoSub: entrada.donoSub,
      pedido: entrada.pedido,
      status: 'PENDENTE',
      tetoAtomico: entrada.tetoAtomico,
      disponivelAtomico: entrada.tetoAtomico,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
      tetoUsdc: atomicoParaUsdc(entrada.tetoAtomico),
      gastoUsdc: '0',
      criadoEm: agora,
      atualizadoEm: agora,
    };
    this.tarefas.set(entrada.tarefaId, resumo);
    await this.eventos.registrar(entrada.tarefaId, 'TAREFA_CRIADA', {
      pedido: entrada.pedido,
      tetoAtomico: entrada.tetoAtomico.toString(),
    });
    return resumo;
  }

  listarPorDono(donoSub: string): Promise<ResumoTarefa[]> {
    const lista = [...this.tarefas.values()]
      .filter((t) => t.donoSub === donoSub)
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    return Promise.resolve(lista);
  }

  async buscarPorId(tarefaId: string): Promise<DetalhesTarefa | undefined> {
    const meta = this.tarefas.get(tarefaId);
    if (!meta) {
      return undefined;
    }
    const eventos = await this.eventos.listar(tarefaId);
    return { ...meta, eventos };
  }

  concluir(tarefaId: string, resposta: string): Promise<void> {
    const atual = this.tarefas.get(tarefaId);
    if (atual) {
      this.tarefas.set(tarefaId, {
        ...atual,
        status: 'CONCLUIDA',
        resposta,
        atualizadoEm: new Date().toISOString(),
      });
    }
    return Promise.resolve();
  }

  falhar(tarefaId: string, erro: string): Promise<void> {
    const atual = this.tarefas.get(tarefaId);
    if (atual) {
      this.tarefas.set(tarefaId, {
        ...atual,
        status: 'FALHOU',
        resposta: erro,
        atualizadoEm: new Date().toISOString(),
      });
    }
    return Promise.resolve();
  }
}
