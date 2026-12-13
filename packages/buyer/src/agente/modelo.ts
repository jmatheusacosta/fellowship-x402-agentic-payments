import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message,
  type Tool,
} from '@aws-sdk/client-bedrock-runtime';
import type { DocumentType } from '@smithy/types';

export interface DefinicaoFerramenta {
  readonly nome: string;
  readonly descricao: string;
  readonly schemaEntrada: Record<string, unknown>;
}

export interface ChamadaFerramenta {
  readonly id: string;
  readonly nome: string;
  readonly entrada: Record<string, unknown>;
}

export interface ResultadoFerramentaMsg {
  readonly toolUseId: string;
  readonly conteudo: unknown;
  readonly erro?: boolean;
}

export type MensagemConversa =
  | { readonly papel: 'user'; readonly texto: string }
  | { readonly papel: 'user'; readonly resultadosFerramentas: readonly ResultadoFerramentaMsg[] }
  | {
      readonly papel: 'assistant';
      readonly texto?: string;
      readonly chamadasFerramentas?: readonly ChamadaFerramenta[];
    };

export type RespostaModelo =
  | { readonly tipo: 'texto'; readonly texto: string; readonly motivoParada: string }
  | {
      readonly tipo: 'tool_use';
      readonly texto?: string;
      readonly chamadas: readonly ChamadaFerramenta[];
      readonly motivoParada: string;
    };

export interface ParametrosConversa {
  readonly sistema: string;
  readonly mensagens: readonly MensagemConversa[];
  readonly ferramentas: readonly DefinicaoFerramenta[];
}

export interface ModeloLinguagem {
  conversar(params: ParametrosConversa): Promise<RespostaModelo>;
}

export interface OpcoesBedrockModelo {
  readonly client?: BedrockRuntimeClient;
  readonly modelId?: string;
  readonly region?: string;
  readonly maxTokens?: number;
}

function paraDocument(valor: unknown): DocumentType {
  return JSON.parse(JSON.stringify(valor)) as DocumentType;
}

function mapearMensagem(msg: MensagemConversa): Message {
  if (msg.papel === 'user') {
    if ('resultadosFerramentas' in msg) {
      return {
        role: 'user',
        content: msg.resultadosFerramentas.map((r) => ({
          toolResult: {
            toolUseId: r.toolUseId,
            content: [{ json: paraDocument(r.conteudo) }],
            status: r.erro ? 'error' : 'success',
          },
        })),
      };
    }
    return {
      role: 'user',
      content: [{ text: msg.texto }],
    };
  }

  const blocos: ContentBlock[] = [];
  if (msg.texto) {
    blocos.push({ text: msg.texto });
  }
  for (const chamada of msg.chamadasFerramentas ?? []) {
    blocos.push({
      toolUse: {
        toolUseId: chamada.id,
        name: chamada.nome,
        input: paraDocument(chamada.entrada),
      },
    });
  }
  return { role: 'assistant', content: blocos };
}

/**
 * Implementação de `ModeloLinguagem` usando Amazon Bedrock Converse API (`temperature: 0`).
 */
export class BedrockModelo implements ModeloLinguagem {
  private readonly client: BedrockRuntimeClient;
  private readonly modelId: string;
  private readonly maxTokens: number;

  constructor(opcoes: OpcoesBedrockModelo = {}) {
    this.client =
      opcoes.client ??
      new BedrockRuntimeClient({
        region: opcoes.region ?? process.env.AWS_REGION ?? 'us-east-1',
      });
    this.modelId =
      opcoes.modelId ??
      process.env.BEDROCK_MODEL_ID ??
      'us.anthropic.claude-haiku-4-5-20251001-v1:0';
    this.maxTokens = opcoes.maxTokens ?? 1500;
  }

  async conversar(params: ParametrosConversa): Promise<RespostaModelo> {
    const tools: Tool[] = params.ferramentas.map((f) => ({
      toolSpec: {
        name: f.nome,
        description: f.descricao,
        inputSchema: { json: paraDocument(f.schemaEntrada) },
      },
    }));

    const resp = await this.client.send(
      new ConverseCommand({
        modelId: this.modelId,
        system: [{ text: params.sistema }],
        messages: params.mensagens.map(mapearMensagem),
        toolConfig: tools.length > 0 ? { tools } : undefined,
        inferenceConfig: {
          temperature: 0,
          maxTokens: this.maxTokens,
        },
      }),
    );

    const blocos = resp.output?.message?.content ?? [];
    const textos: string[] = [];
    const chamadas: ChamadaFerramenta[] = [];

    for (const bloco of blocos) {
      if (bloco.text !== undefined) {
        textos.push(bloco.text);
      }
      if (bloco.toolUse?.toolUseId && bloco.toolUse.name) {
        chamadas.push({
          id: bloco.toolUse.toolUseId,
          nome: bloco.toolUse.name,
          entrada:
            typeof bloco.toolUse.input === 'object' &&
            bloco.toolUse.input !== null &&
            !Array.isArray(bloco.toolUse.input)
              ? bloco.toolUse.input
              : {},
        });
      }
    }

    const texto = textos.join('\n').trim();
    const motivoParada = resp.stopReason ?? 'end_turn';

    if (chamadas.length > 0) {
      return {
        tipo: 'tool_use',
        ...(texto ? { texto } : {}),
        chamadas,
        motivoParada,
      };
    }

    return {
      tipo: 'texto',
      texto,
      motivoParada,
    };
  }
}

export type RoteiroTurno =
  | RespostaModelo
  | ((params: ParametrosConversa, turno: number) => RespostaModelo | Promise<RespostaModelo>);

/**
 * Modelo determinístico roteirizado para testes unitários e cenários canônicos sem Bedrock real.
 */
export class ModeloRoteirizado implements ModeloLinguagem {
  private indice = 0;
  readonly chamadasRecebidas: {
    readonly turno: number;
    readonly sistema: string;
    readonly mensagens: readonly MensagemConversa[];
  }[] = [];

  constructor(private readonly turnos: readonly RoteiroTurno[]) {}

  async conversar(params: ParametrosConversa): Promise<RespostaModelo> {
    const turnoAtual = this.indice;
    this.indice += 1;
    this.chamadasRecebidas.push({
      turno: turnoAtual,
      sistema: params.sistema,
      mensagens: [...params.mensagens],
    });

    const roteiro = this.turnos[turnoAtual];
    if (!roteiro) {
      return {
        tipo: 'texto',
        texto: 'Fim do roteiro de teste sem resposta final.',
        motivoParada: 'end_turn',
      };
    }

    return typeof roteiro === 'function' ? await roteiro(params, turnoAtual) : roteiro;
  }
}
