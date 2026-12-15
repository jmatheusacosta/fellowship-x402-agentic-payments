import { KMSClient, GetPublicKeyCommand } from '@aws-sdk/client-kms';
import { DynamoDBClient, GetItemCommand } from '@aws-sdk/client-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ModeloRoteirizado } from '../src/agente/modelo.js';
import { RepositorioTarefasMemoria } from '../src/api/repositorio.js';
import { LedgerOrcamentoMemoria } from '../src/orcamento/ledger-memoria.js';
import { handler, processarEventoWorker } from '../src/worker/lambda.js';

describe('worker/lambda', () => {
  it('carrega tarefa do repositório (lendo teto do banco) e conclui execução', async () => {
    const repositorio = new RepositorioTarefasMemoria();
    const ledger = new LedgerOrcamentoMemoria();
    const conta = privateKeyToAccount(generatePrivateKey());

    await repositorio.criar({
      tarefaId: 'w-1',
      donoSub: 'sub-a',
      pedido: 'Onde comprar fone-bt-x1?',
      tetoAtomico: 30_000n,
    });

    const res = await processarEventoWorker(
      { tarefaId: 'w-1' },
      {
        repositorio,
        ledger,
        eventos: repositorio.eventos,
        modelo: new ModeloRoteirizado([
          { tipo: 'texto', texto: 'Loja A vence por R$ 200,00.', motivoParada: 'end_turn' },
        ]),
        conta,
        sellerBaseUrl: 'https://seller.teste',
        payToEsperado: '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F',
      },
    );

    expect(res).toEqual({ tarefaId: 'w-1', status: 'CONCLUIDA' });
    const tarefa = await repositorio.buscarPorId('w-1');
    expect(tarefa?.status).toBe('CONCLUIDA');
    expect(tarefa?.resposta).toContain('Loja A vence');
    expect(tarefa?.resposta).toContain('teto da tarefa: 0.03 USDC');
  });

  it('marca tarefa como FALHOU se ocorrer erro inesperado durante a execução', async () => {
    const repositorio = new RepositorioTarefasMemoria();
    const ledger = new LedgerOrcamentoMemoria();
    const conta = privateKeyToAccount(generatePrivateKey());

    await repositorio.criar({
      tarefaId: 'w-2',
      donoSub: 'sub-a',
      pedido: 'Pedido com falha',
      tetoAtomico: 10_000n,
    });

    const res = await processarEventoWorker(
      { tarefaId: 'w-2' },
      {
        repositorio,
        ledger,
        eventos: repositorio.eventos,
        modelo: {
          conversar: () => Promise.reject(new Error('Bedrock indisponível')),
        },
        conta,
        sellerBaseUrl: 'https://seller.teste',
        payToEsperado: '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F',
      },
    );

    expect(res).toEqual({ tarefaId: 'w-2', status: 'FALHOU' });
    const tarefa = await repositorio.buscarPorId('w-2');
    expect(tarefa?.status).toBe('FALHOU');
    expect(tarefa?.resposta).toBe('Bedrock indisponível');
  });

  it('rejeita evento sem tarefaId ou tarefa inexistente', async () => {
    const repositorio = new RepositorioTarefasMemoria();
    const ledger = new LedgerOrcamentoMemoria();
    const conta = privateKeyToAccount(generatePrivateKey());
    const deps = {
      repositorio,
      ledger,
      eventos: repositorio.eventos,
      modelo: new ModeloRoteirizado([]),
      conta,
      sellerBaseUrl: 'https://seller.teste',
      payToEsperado: '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F' as const,
    };

    await expect(processarEventoWorker({ tarefaId: '' }, deps)).rejects.toThrow('tarefaId ausente');
    await expect(processarEventoWorker({ tarefaId: 'nao-existe' }, deps)).rejects.toThrow(
      'Tarefa não encontrada',
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('handler valida variáveis de ambiente obrigatórias e inicializa clientes AWS', async () => {
    await expect(handler({ tarefaId: 'w-env' })).rejects.toThrow('Variável de ambiente');

    vi.stubEnv('TAREFAS_TABLE_NAME', 'TarefasTeste');
    vi.stubEnv('SELLER_API_URL', 'https://seller.teste');
    vi.stubEnv('SELLER_PAY_TO', '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F');
    vi.stubEnv('BEDROCK_MODEL_ID', 'us.anthropic.claude-haiku-4-5-20251001-v1:0');

    const kmsMock = mockClient(KMSClient);
    const ddbMock = mockClient(DynamoDBClient);
    kmsMock.on(GetPublicKeyCommand).rejects(new Error('KMS mockado'));
    ddbMock.on(GetItemCommand).resolves({});

    await expect(handler({ tarefaId: 'w-env' })).rejects.toThrow('KMS mockado');
  });
});
