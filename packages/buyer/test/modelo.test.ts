import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { BedrockModelo, ModeloRoteirizado } from '../src/agente/modelo.js';

const bedrockMock = mockClient(BedrockRuntimeClient);

describe('BedrockModelo', () => {
  beforeEach(() => {
    bedrockMock.reset();
  });

  it('envia system, messages e toolConfig com temperature 0 e interpreta tool_use', async () => {
    bedrockMock.on(ConverseCommand).resolves({
      stopReason: 'tool_use',
      output: {
        message: {
          role: 'assistant',
          content: [
            { text: 'Vou consultar o catálogo.' },
            {
              toolUse: {
                toolUseId: 'call-1',
                name: 'consultar_catalogo',
                input: { sku: 'fone-bt-x1', cep: '01310-100' },
              },
            },
          ],
        },
      },
    });

    const modelo = new BedrockModelo({
      client: new BedrockRuntimeClient({}),
      modelId: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
    });

    const resp = await modelo.conversar({
      sistema: 'Assistente de compras',
      mensagens: [{ papel: 'user', texto: 'Quero fone-bt-x1' }],
      ferramentas: [
        {
          nome: 'consultar_catalogo',
          descricao: 'Consulta catálogo gratuito',
          schemaEntrada: { type: 'object', properties: { sku: { type: 'string' } } },
        },
      ],
    });

    expect(resp).toEqual({
      tipo: 'tool_use',
      texto: 'Vou consultar o catálogo.',
      chamadas: [
        {
          id: 'call-1',
          nome: 'consultar_catalogo',
          entrada: { sku: 'fone-bt-x1', cep: '01310-100' },
        },
      ],
      motivoParada: 'tool_use',
    });

    const calls = bedrockMock.commandCalls(ConverseCommand);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.args[0].input.inferenceConfig?.temperature).toBe(0);
    expect(calls[0]?.args[0].input.toolConfig?.tools).toHaveLength(1);
  });

  it('mapeia histórico com assistant toolUse e user toolResult e retorna texto final', async () => {
    bedrockMock.on(ConverseCommand).resolves({
      stopReason: 'end_turn',
      output: {
        message: {
          role: 'assistant',
          content: [{ text: 'Loja A vence por R$ 200,00.' }],
        },
      },
    });

    const modelo = new BedrockModelo({ client: new BedrockRuntimeClient({}) });
    const resp = await modelo.conversar({
      sistema: 'Sistema',
      mensagens: [
        { papel: 'user', texto: 'Oi' },
        {
          papel: 'assistant',
          chamadasFerramentas: [{ id: 'c1', nome: 'consultar_catalogo', entrada: { sku: 'x' } }],
        },
        {
          papel: 'user',
          resultadosFerramentas: [{ toolUseId: 'c1', conteudo: { ok: true }, erro: false }],
        },
      ],
      ferramentas: [],
    });

    expect(resp).toEqual({
      tipo: 'texto',
      texto: 'Loja A vence por R$ 200,00.',
      motivoParada: 'end_turn',
    });
  });
});

describe('ModeloRoteirizado', () => {
  it('reproduz turnos sequenciais e registra chamadas recebidas', async () => {
    const modelo = new ModeloRoteirizado([
      {
        tipo: 'tool_use',
        chamadas: [{ id: '1', nome: 'consultar_catalogo', entrada: { sku: 'fone-bt-x1' } }],
        motivoParada: 'tool_use',
      },
      (_params, turno) => ({
        tipo: 'texto',
        texto: `Concluído no turno ${String(turno)}`,
        motivoParada: 'end_turn',
      }),
    ]);

    const r1 = await modelo.conversar({ sistema: 'S', mensagens: [], ferramentas: [] });
    const r2 = await modelo.conversar({ sistema: 'S', mensagens: [], ferramentas: [] });
    const r3 = await modelo.conversar({ sistema: 'S', mensagens: [], ferramentas: [] });

    expect(r1.tipo).toBe('tool_use');
    expect(r2).toEqual({
      tipo: 'texto',
      texto: 'Concluído no turno 1',
      motivoParada: 'end_turn',
    });
    expect(r3.tipo).toBe('texto');
    expect(modelo.chamadasRecebidas).toHaveLength(3);
  });
});
