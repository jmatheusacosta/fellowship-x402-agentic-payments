import {
  AgregadorCuponsQuerySchema,
  atomicoParaUsdc,
  CatalogoQuerySchema,
  EntregasCotacoesReqSchema,
  formatarBRL,
  LojaCuponsAplicaveisReqSchema,
} from '@app/shared';
import type { RegistroEventos } from '../orcamento/eventos.js';
import type { LedgerOrcamento } from '../orcamento/ledger.js';
import { ErroPagamentoBloqueado } from '../x402/cliente-pagador.js';
import type { DefinicaoFerramenta } from './modelo.js';

function lerInteiroNaoNegativo(valor: unknown, campo: string, padrao?: number): number {
  if (valor === undefined && padrao !== undefined) {
    return padrao;
  }
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 0) {
    throw new RangeError(`${campo} deve ser um inteiro não negativo`);
  }
  return valor;
}

export interface DependenciasFerramentas {
  readonly sellerBaseUrl: string;
  readonly fetchGratuito?: typeof fetch;
  readonly fetchPago: typeof fetch;
  readonly ledger: LedgerOrcamento;
  readonly eventos: RegistroEventos;
  readonly tarefaId: string;
}

export const DEFINICOES_FERRAMENTAS: readonly DefinicaoFerramenta[] = [
  {
    nome: 'consultar_catalogo',
    descricao:
      'Consulta gratuita ao catálogo de lojas, preços de etiqueta, elegibilidade a cupom e regras de frete/retirada.',
    schemaEntrada: {
      type: 'object',
      properties: {
        sku: {
          type: 'string',
          enum: ['fone-bt-x1', 'mouse-m3', 'teclado-k2'],
          description: 'SKU do produto desejado.',
        },
        cep: {
          type: 'string',
          description: 'CEP brasileiro com 8 dígitos (opcional, ex.: 01310-100).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    nome: 'listar_ofertas_pagas',
    descricao:
      'Lista gratuita das fontes de dados pagas (preço em USDC, cobertura e atualização) e do saldo disponível atual da tarefa (somente leitura).',
    schemaEntrada: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    nome: 'comprar_cupons_agregador',
    descricao:
      'Compra (0,01 USDC) lista pública de cupons no agregador. Útil para descobrir lojas candidatas; não confirma elegibilidade exata.',
    schemaEntrada: {
      type: 'object',
      properties: {
        sku: { type: 'string', enum: ['fone-bt-x1', 'mouse-m3', 'teclado-k2'] },
        loja: { type: 'string', enum: ['loja-a', 'loja-b', 'loja-c'] },
      },
      additionalProperties: false,
    },
  },
  {
    nome: 'comprar_cupom_loja',
    descricao:
      'Compra (0,03 USDC) a confirmação exata do melhor cupom aplicável em uma loja específica para um carrinho e perfil de cliente.',
    schemaEntrada: {
      type: 'object',
      properties: {
        loja: { type: 'string', enum: ['loja-a', 'loja-b', 'loja-c'] },
        itens: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              sku: { type: 'string', enum: ['fone-bt-x1', 'mouse-m3', 'teclado-k2'] },
              quantidade: { type: 'integer', minimum: 1, maximum: 10 },
            },
            required: ['sku', 'quantidade'],
            additionalProperties: false,
          },
        },
        perfil: {
          type: 'object',
          properties: {
            primeiraCompraEm: {
              type: 'array',
              items: { type: 'string', enum: ['loja-a', 'loja-b', 'loja-c'] },
            },
          },
          required: ['primeiraCompraEm'],
          additionalProperties: false,
        },
      },
      required: ['loja', 'itens', 'perfil'],
      additionalProperties: false,
    },
  },
  {
    nome: 'comprar_cotacao_frete',
    descricao:
      'Compra (0,02 USDC) cotações de frete e prazo de entrega para um CEP e até 3 ofertas finalistas.',
    schemaEntrada: {
      type: 'object',
      properties: {
        cep: { type: 'string', description: 'CEP de destino (8 dígitos).' },
        ofertas: {
          type: 'array',
          minItems: 1,
          maxItems: 3,
          items: {
            type: 'object',
            properties: {
              loja: { type: 'string', enum: ['loja-a', 'loja-b', 'loja-c'] },
              itens: {
                type: 'array',
                minItems: 1,
                items: {
                  type: 'object',
                  properties: {
                    sku: { type: 'string', enum: ['fone-bt-x1', 'mouse-m3', 'teclado-k2'] },
                    quantidade: { type: 'integer', minimum: 1, maximum: 10 },
                  },
                  required: ['sku', 'quantidade'],
                  additionalProperties: false,
                },
              },
            },
            required: ['loja', 'itens'],
            additionalProperties: false,
          },
        },
      },
      required: ['cep', 'ofertas'],
      additionalProperties: false,
    },
  },
  {
    nome: 'calcular_preco_final',
    descricao:
      'Calcula de forma determinística o preço final em centavos (preço - desconto + frete) e o valor formatado em reais.',
    schemaEntrada: {
      type: 'object',
      properties: {
        precoCentavos: { type: 'integer', minimum: 0 },
        descontoCentavos: { type: 'integer', minimum: 0 },
        freteCentavos: { type: 'integer', minimum: 0 },
      },
      required: ['precoCentavos'],
      additionalProperties: false,
    },
  },
];

function limparBaseUrl(url: string): string {
  let limpa = url;
  while (limpa.endsWith('/')) {
    limpa = limpa.slice(0, -1);
  }
  return limpa;
}

async function executarRequisicaoPaga(
  fetchPago: typeof fetch,
  url: string,
  init: RequestInit,
  transformar?: (dados: Record<string, unknown>) => Record<string, unknown>,
): Promise<unknown> {
  try {
    const resp = await fetchPago(url, init);
    const corpo = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) {
      return {
        erro: true,
        status: resp.status,
        detalhes: corpo,
      };
    }
    return transformar ? transformar(corpo) : corpo;
  } catch (erro) {
    if (erro instanceof ErroPagamentoBloqueado) {
      return {
        bloqueado: true,
        motivo: erro.motivo,
        mensagem: erro.message,
      };
    }
    throw erro;
  }
}

export interface RegistroExecucaoFerramenta {
  readonly conteudo: unknown;
  readonly erro: boolean;
}

/**
 * Cria o executor das ferramentas gratuitas e pagas do agente buyer.
 */
export function criarExecutorFerramentas(
  deps: DependenciasFerramentas,
): (nome: string, entrada: Record<string, unknown>) => Promise<RegistroExecucaoFerramenta> {
  const baseUrl = limparBaseUrl(deps.sellerBaseUrl);
  const fetchGratuito = deps.fetchGratuito ?? fetch;

  return async (nome, entrada) => {
    try {
      switch (nome) {
        case 'consultar_catalogo': {
          const query = CatalogoQuerySchema.parse(entrada);
          const params = new URLSearchParams();
          if (query.sku) {
            params.set('sku', query.sku);
          }
          if (query.cep) {
            params.set('cep', query.cep);
          }
          const qs = params.toString();
          const resp = await fetchGratuito(`${baseUrl}/catalogo${qs ? `?${qs}` : ''}`);
          const dados: unknown = await resp.json();
          await deps.eventos.registrar(deps.tarefaId, 'CATALOGO_CONSULTADO', {
            sku: query.sku ?? null,
            cep: query.cep ?? null,
            status: resp.status,
          });
          return { conteudo: dados, erro: !resp.ok };
        }

        case 'listar_ofertas_pagas': {
          const resp = await fetchGratuito(`${baseUrl}/ofertas`);
          const dados: unknown = await resp.json();
          const saldo = await deps.ledger.saldo(deps.tarefaId);
          return {
            conteudo: {
              ofertas: dados,
              orcamentoSomenteLeitura: {
                disponivelUSDC: atomicoParaUsdc(saldo.disponivelAtomico),
                gastoUSDC: atomicoParaUsdc(saldo.gastoAtomico),
                tetoUSDC: atomicoParaUsdc(saldo.tetoAtomico),
              },
            },
            erro: !resp.ok,
          };
        }

        case 'comprar_cupons_agregador': {
          const query = AgregadorCuponsQuerySchema.parse(entrada);
          const params = new URLSearchParams();
          if (query.sku) {
            params.set('sku', query.sku);
          }
          if (query.loja) {
            params.set('loja', query.loja);
          }
          const qs = params.toString();
          const conteudo = await executarRequisicaoPaga(
            deps.fetchPago,
            `${baseUrl}/agregador/cupons${qs ? `?${qs}` : ''}`,
            { method: 'GET' },
            (dados) => ({
              ...dados,
              aviso: 'Elegibilidade não confirmada para este carrinho e perfil.',
            }),
          );
          return { conteudo, erro: false };
        }

        case 'comprar_cupom_loja': {
          const body = LojaCuponsAplicaveisReqSchema.parse(entrada);
          const conteudo = await executarRequisicaoPaga(
            deps.fetchPago,
            `${baseUrl}/loja/cupons/aplicaveis`,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            },
          );
          return { conteudo, erro: false };
        }

        case 'comprar_cotacao_frete': {
          const body = EntregasCotacoesReqSchema.parse(entrada);
          const conteudo = await executarRequisicaoPaga(
            deps.fetchPago,
            `${baseUrl}/entregas/cotacoes`,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            },
          );
          return { conteudo, erro: false };
        }

        case 'calcular_preco_final': {
          const precoCentavos = lerInteiroNaoNegativo(entrada.precoCentavos, 'precoCentavos');
          const descontoCentavos = lerInteiroNaoNegativo(
            entrada.descontoCentavos,
            'descontoCentavos',
            0,
          );
          const freteCentavos = lerInteiroNaoNegativo(entrada.freteCentavos, 'freteCentavos', 0);
          const totalCentavos = Math.max(0, precoCentavos - descontoCentavos) + freteCentavos;
          return {
            conteudo: {
              precoCentavos,
              descontoCentavos,
              freteCentavos,
              totalCentavos,
              totalFormatado: formatarBRL(totalCentavos),
            },
            erro: false,
          };
        }

        default:
          return {
            conteudo: { erro: true, mensagem: `Ferramenta desconhecida: ${nome}` },
            erro: true,
          };
      }
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'Erro inesperado ao executar tool';
      return {
        conteudo: { erro: true, mensagem },
        erro: true,
      };
    }
  };
}
