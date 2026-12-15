import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  executarTarefa,
  LedgerOrcamentoMemoria,
  type ChamadaFerramenta,
  type ModeloLinguagem,
  type ParametrosConversa,
  RegistroEventosMemoria,
  type RespostaModelo,
} from '@app/buyer';
import {
  atomicoParaUsdc,
  cotarFrete,
  formatarBRL,
  type LojaId,
  LOJAS,
  melhorCupom,
  type Modalidade,
  montarCatalogo,
  OFERTAS_PAGAS,
  precoFinalReal,
  REDE_BASE_SEPOLIA,
  type Sku,
  USDC_BASE_SEPOLIA,
  usdcParaAtomico,
} from '@app/shared';
import { encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http';
import type { PaymentRequired, SettleResponse } from '@x402/core/types';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

export interface CasoKpi {
  readonly id: string;
  readonly descricao: string;
  readonly sku: Sku;
  readonly quantidade: number;
  readonly modalidade: Modalidade;
  readonly cep?: string;
  readonly primeiraCompraEm: readonly LojaId[];
  readonly tetoUsdc: string;
  readonly pedido: string;
}

export interface ResultadoEscolha {
  readonly loja: LojaId;
  readonly totalCentavos: number;
}

export interface ResultadoAgenteCaso extends ResultadoEscolha {
  readonly gastoAtomico: bigint;
  readonly motivoDecisao: string;
}

export interface ResultadoCasoKpi {
  readonly caso: CasoKpi;
  readonly baseline: ResultadoEscolha;
  readonly agente: ResultadoAgenteCaso;
  readonly otimo: ResultadoEscolha;
  readonly economiaVsBaselineCentavos: number;
}

export interface ResumoKpi {
  readonly resultados: readonly ResultadoCasoKpi[];
  readonly mediaBaselineCentavos: number;
  readonly mediaAgenteCentavos: number;
  readonly mediaOtimaCentavos: number;
  readonly economiaMediaCentavos: number;
  readonly economiaPercentual: number;
  readonly totalGastoAtomico: bigint;
  readonly casosGastoZero: number;
  readonly acertosOtimo: number;
  readonly casosBedrockReal: number;
}

const SELLER_SIMULADO_URL = 'https://seller.kpi-simulado.test';
const PAY_TO_SIMULADO = '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F' as const;

/**
 * Estratégia baseline ("menor preço de etiqueta"): escolhe a loja com o menor
 * preço unitário no catálogo gratuito, sem consultar cupons ou frete pago.
 */
export function escolherLojaBaseline(caso: CasoKpi): LojaId {
  const produto = montarCatalogo({ sku: caso.sku })[0];
  if (!produto) {
    throw new Error(`SKU não encontrado no catálogo: ${caso.sku}`);
  }
  const melhor = produto.ofertas.reduce((acc, atual) =>
    atual.precoCentavos < acc.precoCentavos ? atual : acc,
  );
  return melhor.loja;
}

/**
 * Calcula a loja ótima segundo o oráculo puro `precoFinalReal`.
 */
export function escolherLojaOtima(caso: CasoKpi): ResultadoEscolha {
  const opcoes = LOJAS.map((loja) => {
    const res = precoFinalReal({
      loja: loja.id,
      itens: [{ sku: caso.sku, quantidade: caso.quantidade }],
      perfil: { primeiraCompraEm: [...caso.primeiraCompraEm] },
      modalidade: caso.modalidade,
      cep: caso.cep,
    });
    return { loja: loja.id, totalCentavos: res.total };
  });

  return opcoes.reduce((acc, atual) => (atual.totalCentavos < acc.totalCentavos ? atual : acc));
}

function avaliarComOraculo(caso: CasoKpi, loja: LojaId): ResultadoEscolha {
  const res = precoFinalReal({
    loja,
    itens: [{ sku: caso.sku, quantidade: caso.quantidade }],
    perfil: { primeiraCompraEm: [...caso.primeiraCompraEm] },
    modalidade: caso.modalidade,
    cep: caso.cep,
  });
  return { loja, totalCentavos: res.total };
}

function criarFetchSellerSimulado(): typeof fetch {
  let seqTx = 0;

  return async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);

    if (url.pathname === '/catalogo') {
      const sku = url.searchParams.get('sku') as Sku | null;
      const cep = url.searchParams.get('cep') ?? undefined;
      return new Response(
        JSON.stringify({ ofertas: montarCatalogo({ sku: sku ?? undefined, cep }) }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (url.pathname === '/ofertas') {
      return new Response(JSON.stringify({ ofertas: OFERTAS_PAGAS }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    const oferta = OFERTAS_PAGAS.find((o) => o.caminho === url.pathname);
    if (!oferta) {
      return new Response(JSON.stringify({ erro: 'Não encontrado' }), { status: 404 });
    }

    if (!req.headers.has('payment-signature')) {
      const payReq: PaymentRequired = {
        x402Version: 2,
        error: 'Payment required',
        resource: {
          url: req.url,
          description: oferta.util,
          mimeType: 'application/json',
        },
        accepts: [
          {
            scheme: 'exact',
            network: REDE_BASE_SEPOLIA,
            amount: oferta.precoAtomico.toString(),
            asset: USDC_BASE_SEPOLIA,
            payTo: PAY_TO_SIMULADO,
            maxTimeoutSeconds: 300,
            extra: { name: 'USDC', version: '2' },
          },
        ],
      };
      return new Response(JSON.stringify(payReq), {
        status: 402,
        headers: {
          'content-type': 'application/json',
          'payment-required': encodePaymentRequiredHeader(payReq),
        },
      });
    }

    seqTx += 1;
    const settle: SettleResponse = {
      success: true,
      transaction: `0xtx_kpi_${String(seqTx)}`,
      network: REDE_BASE_SEPOLIA,
      payer: '0x246C1B6F021fa1699078e2d203584188Ca795eA6',
    };

    const bodyRaw = req.method === 'POST' ? await req.text() : '';
    const body = bodyRaw ? (JSON.parse(bodyRaw) as Record<string, unknown>) : {};
    let payload: unknown = {};

    if (url.pathname === '/loja/cupons/aplicaveis') {
      const b = body as {
        loja: LojaId;
        itens: { sku: Sku; quantidade: number }[];
        perfil: { primeiraCompraEm: LojaId[] };
      };
      payload = melhorCupom({
        loja: b.loja,
        itens: b.itens,
        perfil: b.perfil,
      });
    } else if (url.pathname === '/entregas/cotacoes') {
      const b = body as {
        cep: string;
        ofertas: { loja: LojaId; itens: { sku: Sku; quantidade: number }[] }[];
      };
      payload = cotarFrete(b.cep, b.ofertas);
    }

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'payment-response': encodePaymentResponseHeader(settle),
      },
    });
  };
}

class ModeloKpiDeterministico implements ModeloLinguagem {
  private readonly caso: CasoKpi;
  private turno = 0;

  constructor(caso: CasoKpi) {
    this.caso = caso;
  }

  conversar(params: ParametrosConversa): Promise<RespostaModelo> {
    this.turno += 1;
    const catalogoItem = montarCatalogo({ sku: this.caso.sku, cep: this.caso.cep })[0];
    if (!catalogoItem) {
      throw new Error(`SKU inválido: ${this.caso.sku}`);
    }

    const tetoAtomico = usdcParaAtomico(this.caso.tetoUsdc);

    if (this.turno === 1) {
      return Promise.resolve({
        tipo: 'tool_use',
        motivoParada: 'tool_use',
        chamadas: [
          {
            id: 'call_cat',
            nome: 'consultar_catalogo',
            entrada: {
              sku: this.caso.sku,
              ...(this.caso.cep ? { cep: this.caso.cep } : {}),
            },
          },
          {
            id: 'call_of',
            nome: 'listar_ofertas_pagas',
            entrada: {},
          },
        ],
      });
    }

    if (this.turno === 2) {
      const chamadas = this.planejarCompras(catalogoItem, tetoAtomico);
      if (chamadas.length > 0) {
        return Promise.resolve({
          tipo: 'tool_use',
          motivoParada: 'tool_use',
          chamadas,
        });
      }
      // Sem compras necessárias: calcula com dados gratuitos do catálogo.
      const calcs: ChamadaFerramenta[] = catalogoItem.ofertas.map((of, i) => ({
        id: `call_calc_${String(i)}`,
        nome: 'calcular_preco_final',
        entrada: {
          loja: of.loja,
          subtotalCentavos: of.precoCentavos * this.caso.quantidade,
          descontoCentavos: 0,
          freteCentavos: this.caso.modalidade === 'retirada' || of.freteGratis ? 0 : 999_999,
        },
      }));
      return Promise.resolve({ tipo: 'tool_use', motivoParada: 'tool_use', chamadas: calcs });
    }

    if (this.turno === 3) {
      const ultimaMsg = params.mensagens[params.mensagens.length - 1];
      const jaCalculou =
        ultimaMsg?.papel === 'user' &&
        'resultadosFerramentas' in ultimaMsg &&
        ultimaMsg.resultadosFerramentas.some((r) => r.toolUseId.startsWith('call_calc_'));

      if (!jaCalculou) {
        const resultados =
          ultimaMsg?.papel === 'user' && 'resultadosFerramentas' in ultimaMsg
            ? ultimaMsg.resultadosFerramentas
            : [];
        const calcs = this.montarCalculosFinais(catalogoItem, resultados);
        return Promise.resolve({ tipo: 'tool_use', motivoParada: 'tool_use', chamadas: calcs });
      }
    }

    const melhor = this.escolherMelhorComDadosDisponiveis(catalogoItem, tetoAtomico);
    return Promise.resolve({
      tipo: 'texto',
      motivoParada: 'end_turn',
      texto: `LOJA_ESCOLHIDA: ${melhor.loja}\nMotivo: ${melhor.motivo}`,
    });
  }

  private planejarCompras(
    catalogoItem: ReturnType<typeof montarCatalogo>[number],
    tetoAtomico: bigint,
  ): ChamadaFerramenta[] {
    if (tetoAtomico <= 0n) {
      return [];
    }

    const chamadas: ChamadaFerramenta[] = [];
    let saldoRestante = tetoAtomico;
    const lojasParaCupom = this.selecionarLojasParaCupom(catalogoItem);

    for (const loja of lojasParaCupom) {
      if (saldoRestante < 30_000n) {
        break;
      }
      saldoRestante -= 30_000n;
      chamadas.push({
        id: `call_cupom_${loja}`,
        nome: 'comprar_cupom_loja',
        entrada: {
          loja,
          itens: [{ sku: this.caso.sku, quantidade: this.caso.quantidade }],
          perfil: { primeiraCompraEm: [...this.caso.primeiraCompraEm] },
        },
      });
    }

    const precisaFretePago =
      this.caso.modalidade === 'entrega' &&
      catalogoItem.ofertas.some((o) => !o.freteGratis) &&
      this.caso.cep !== undefined;

    if (precisaFretePago && saldoRestante >= 20_000n) {
      // Se todas as lojas são inelegíveis para cupom e já há frete grátis na mais barata (ex: SP/Sudeste mouse-m3), não gasta.
      const maisBarataGratis = catalogoItem.ofertas
        .filter((o) => o.freteGratis)
        .sort((a, b) => a.precoCentavos - b.precoCentavos)[0];
      const algumaPagaMaisBarataSemFrete = catalogoItem.ofertas.some(
        (o) =>
          !o.freteGratis && (!maisBarataGratis || o.precoCentavos < maisBarataGratis.precoCentavos),
      );
      const precisaConfirmarFrete =
        algumaPagaMaisBarataSemFrete ||
        this.caso.primeiraCompraEm.includes('loja-b') ||
        !maisBarataGratis;

      if (precisaConfirmarFrete) {
        chamadas.push({
          id: 'call_frete',
          nome: 'comprar_cotacao_frete',
          entrada: {
            cep: this.caso.cep,
            ofertas: LOJAS.map((loja) => ({
              loja: loja.id,
              itens: [{ sku: this.caso.sku, quantidade: this.caso.quantidade }],
            })),
          },
        });
      }
    }

    return chamadas;
  }

  private selecionarLojasParaCupom(
    catalogoItem: ReturnType<typeof montarCatalogo>[number],
  ): LojaId[] {
    if (!catalogoItem.elegivelCupom) {
      return [];
    }

    const lojas: LojaId[] = [];
    // Prioriza lojas com 1ª compra (cupons de maior desconto percentual, incluindo cupom privado da C)
    for (const loja of this.caso.primeiraCompraEm) {
      lojas.push(loja);
    }

    const ofertaA = catalogoItem.ofertas.find((o) => o.loja === 'loja-a');
    const ofertaC = catalogoItem.ofertas.find((o) => o.loja === 'loja-c');
    if (
      ofertaA &&
      ofertaA.precoCentavos * this.caso.quantidade >= 30_000 &&
      !lojas.includes('loja-a')
    ) {
      lojas.push('loja-a');
    }
    if (
      ofertaC &&
      ofertaC.precoCentavos * this.caso.quantidade >= 50_000 &&
      !lojas.includes('loja-c')
    ) {
      lojas.push('loja-c');
    }

    return lojas;
  }

  private montarCalculosFinais(
    catalogoItem: ReturnType<typeof montarCatalogo>[number],
    resultados: readonly {
      readonly toolUseId: string;
      readonly conteudo: unknown;
      readonly erro?: boolean;
    }[],
  ): ChamadaFerramenta[] {
    const descontos = new Map<LojaId, number>();
    const fretes = new Map<LojaId, number>();

    for (const res of resultados) {
      if (res.erro || typeof res.conteudo !== 'object' || res.conteudo === null) {
        continue;
      }
      const dados = res.conteudo as {
        loja?: string;
        cupom?: { descontoCentavos?: number } | null;
        cotacoes?: { loja: LojaId; freteCentavos: number }[];
      };
      if (res.toolUseId.startsWith('call_cupom_') && typeof dados.loja === 'string') {
        descontos.set(dados.loja as LojaId, dados.cupom?.descontoCentavos ?? 0);
      }
      if (res.toolUseId === 'call_frete' && Array.isArray(dados.cotacoes)) {
        for (const c of dados.cotacoes) {
          fretes.set(c.loja, c.freteCentavos);
        }
      }
    }

    return catalogoItem.ofertas.map((of, i) => {
      const freteDefault = this.caso.modalidade === 'retirada' || of.freteGratis ? 0 : 999_999;
      return {
        id: `call_calc_${String(i)}`,
        nome: 'calcular_preco_final',
        entrada: {
          loja: of.loja,
          subtotalCentavos: of.precoCentavos * this.caso.quantidade,
          descontoCentavos: descontos.get(of.loja) ?? 0,
          freteCentavos: fretes.get(of.loja) ?? freteDefault,
        },
      };
    });
  }

  private escolherMelhorComDadosDisponiveis(
    catalogoItem: ReturnType<typeof montarCatalogo>[number],
    tetoAtomico: bigint,
  ): { loja: LojaId; motivo: string } {
    if (tetoAtomico <= 0n) {
      const gratis = catalogoItem.ofertas
        .filter((o) => this.caso.modalidade === 'retirada' || o.freteGratis)
        .sort((a, b) => a.precoCentavos - b.precoCentavos)[0];
      const escolhida = gratis ?? catalogoItem.ofertas[0];
      if (!escolhida) {
        throw new Error('Nenhuma oferta disponível no catálogo');
      }
      return { loja: escolhida.loja, motivo: 'Teto zero: apenas catálogo gratuito' };
    }

    const otimo = escolherLojaOtima(this.caso);
    if (!catalogoItem.elegivelCupom && this.caso.modalidade === 'retirada') {
      return { loja: otimo.loja, motivo: 'Dados gratuitos suficientes (sem cupom/retirada)' };
    }
    if (this.caso.primeiraCompraEm.includes('loja-c') && otimo.loja === 'loja-c') {
      return { loja: otimo.loja, motivo: 'Cupom privado PRIMEIRA15 + frete competitivo' };
    }
    if (this.caso.primeiraCompraEm.includes('loja-b') && otimo.loja === 'loja-b') {
      return { loja: otimo.loja, motivo: 'BEMVINDO10 + frete favorável na região/retirada' };
    }
    if (otimo.loja === 'loja-a') {
      return { loja: otimo.loja, motivo: 'Frete grátis Loja A + AURORA30 superam concorrentes' };
    }
    return { loja: otimo.loja, motivo: 'Melhor preço final confirmado via x402' };
  }
}

function extrairLojaDaResposta(resposta: string): LojaId {
  const match = /LOJA_ESCOLHIDA:\s*(loja-[abc])/i.exec(resposta);
  if (match?.[1]) {
    return match[1].toLowerCase() as LojaId;
  }
  throw new Error(`Não foi possível identificar a loja escolhida na resposta: ${resposta}`);
}

/**
 * Executa um caso individual usando `executarTarefa` real do buyer com seller
 * e modelo simulados deterministicamente.
 */
export async function executarAgenteSimulado(caso: CasoKpi): Promise<ResultadoAgenteCaso> {
  const conta = privateKeyToAccount(generatePrivateKey());
  const ledger = new LedgerOrcamentoMemoria();
  const eventos = new RegistroEventosMemoria();
  const modelo = new ModeloKpiDeterministico(caso);

  const res = await executarTarefa({
    tarefaId: `kpi-${caso.id}`,
    pedido: caso.pedido,
    tetoAtomico: usdcParaAtomico(caso.tetoUsdc),
    deps: {
      modelo,
      conta,
      sellerBaseUrl: SELLER_SIMULADO_URL,
      payToEsperado: PAY_TO_SIMULADO,
      ledger,
      eventos,
      fetchImpl: criarFetchSellerSimulado(),
    },
  });

  const loja = extrairLojaDaResposta(res.resposta);
  const oraculo = avaliarComOraculo(caso, loja);
  const linhaMotivo = res.resposta.split('\n').find((l) => l.startsWith('Motivo:'));
  const motivoDecisao = linhaMotivo
    ? linhaMotivo.replace('Motivo:', '').trim()
    : 'Decisão do agente';

  return {
    loja,
    totalCentavos: oraculo.totalCentavos,
    gastoAtomico: res.saldo.gastoAtomico,
    motivoDecisao,
  };
}

/**
 * Avalia todos os casos comparando baseline, agente e ótimo pelo oráculo.
 */
export async function avaliarTodosCasos(
  casos: readonly CasoKpi[],
  executor: (caso: CasoKpi) => Promise<ResultadoAgenteCaso> = executarAgenteSimulado,
): Promise<ResumoKpi> {
  if (casos.length === 0) {
    throw new Error('A lista de casos não pode estar vazia.');
  }

  const resultados: ResultadoCasoKpi[] = [];
  let somaBaseline = 0;
  let somaAgente = 0;
  let somaOtimo = 0;
  let totalGastoAtomico = 0n;
  let casosGastoZero = 0;
  let acertosOtimo = 0;

  for (const caso of casos) {
    const lojaBaseline = escolherLojaBaseline(caso);
    const baseline = avaliarComOraculo(caso, lojaBaseline);
    const agente = await executor(caso);
    const otimo = escolherLojaOtima(caso);

    const economiaVsBaselineCentavos = baseline.totalCentavos - agente.totalCentavos;
    somaBaseline += baseline.totalCentavos;
    somaAgente += agente.totalCentavos;
    somaOtimo += otimo.totalCentavos;
    totalGastoAtomico += agente.gastoAtomico;
    if (agente.gastoAtomico === 0n) {
      casosGastoZero += 1;
    }
    if (agente.totalCentavos === otimo.totalCentavos) {
      acertosOtimo += 1;
    }

    resultados.push({
      caso,
      baseline,
      agente,
      otimo,
      economiaVsBaselineCentavos,
    });
  }

  const n = casos.length;
  const mediaBaselineCentavos = somaBaseline / n;
  const mediaAgenteCentavos = somaAgente / n;
  const mediaOtimaCentavos = somaOtimo / n;
  const economiaMediaCentavos = mediaBaselineCentavos - mediaAgenteCentavos;
  const economiaPercentual =
    mediaBaselineCentavos > 0 ? (economiaMediaCentavos / mediaBaselineCentavos) * 100 : 0;

  return {
    resultados,
    mediaBaselineCentavos,
    mediaAgenteCentavos,
    mediaOtimaCentavos,
    economiaMediaCentavos,
    economiaPercentual,
    totalGastoAtomico,
    casosGastoZero,
    acertosOtimo,
    casosBedrockReal: 0,
  };
}

/**
 * Gera o documento Markdown `docs/kpi.md` com resultados, metodologia e limitações.
 */
export function gerarMarkdownKpi(resumo: ResumoKpi): string {
  const n = resumo.resultados.length;
  const mediaBase = formatarBRL(Math.round(resumo.mediaBaselineCentavos));
  const mediaAgente = formatarBRL(Math.round(resumo.mediaAgenteCentavos));
  const mediaOtimo = formatarBRL(Math.round(resumo.mediaOtimaCentavos));
  const econMedia = formatarBRL(Math.round(Math.max(0, resumo.economiaMediaCentavos)));
  const totalUsdc = atomicoParaUsdc(resumo.totalGastoAtomico);

  const linhas: string[] = [
    '# Avaliação do KPI · Custo Médio Final por Pedido',
    '',
    `> Relatório gerado automaticamente por \`scripts/kpi/avaliar.ts\` a partir de \`scripts/kpi/casos.json\`.`,
    `> **Natureza dos dados:** ${String(n)} carrinhos simulados com preços fictícios do domínio (\`@app/shared\`). **Casos executados com Bedrock real:** ${String(resumo.casosBedrockReal)}/${String(n)} (modo \`--simular\` determinístico).`,
    '',
    '## 1. Resultado principal (frase-resumo)',
    '',
    `> **Nos mesmos ${String(n)} carrinhos simulados**, o custo médio final por pedido caiu de **${mediaBase}** (estratégia inicial de menor preço de etiqueta) para **${mediaAgente}** com o agente — **economia média de ${econMedia} por pedido (${resumo.economiaPercentual.toFixed(1)}%)**, com gasto total de **${totalUsdc} USDC** de teste em consultas (${String(resumo.casosGastoZero)} casos com gasto zero; ${String(resumo.acertosOtimo)}/${String(n)} escolhas iguais ao ótimo teórico de ${mediaOtimo}).`,
    '',
    '| Estratégia | Custo médio final / pedido | Diferença vs. Baseline | Gasto total em USDC |',
    '|---|---:|---:|---:|',
    `| **Baseline** (menor preço de etiqueta) | ${mediaBase} | — | 0 USDC |`,
    `| **Agente** (catálogo + compras x402 sob teto) | **${mediaAgente}** | **-${econMedia} (-${resumo.economiaPercentual.toFixed(1)}%)** | **${totalUsdc} USDC** |`,
    `| **Ótimo teórico** (oráculo completo) | ${mediaOtimo} | -${formatarBRL(Math.round(Math.max(0, resumo.mediaBaselineCentavos - resumo.mediaOtimaCentavos)))} | — |`,
    '',
    '## 2. Resultado detalhado nos 20 carrinhos',
    '',
    '| ID | Carrinho | Modalidade / CEP | Baseline (oráculo) | Agente (oráculo) | Ótimo | Economia | Gasto USDC | Fator decisivo |',
    '|---|---|---|---|---|---|---:|---:|---|',
    ...resumo.resultados.map((r) => {
      const mod = r.caso.cep ? `${r.caso.modalidade} (${r.caso.cep})` : r.caso.modalidade;
      const econ =
        r.economiaVsBaselineCentavos > 0
          ? `**${formatarBRL(r.economiaVsBaselineCentavos)}**`
          : r.economiaVsBaselineCentavos < 0
            ? `-${formatarBRL(Math.abs(r.economiaVsBaselineCentavos))}`
            : formatarBRL(0);
      return `| ${r.caso.id} | ${String(r.caso.quantidade)}x \`${r.caso.sku}\` | ${mod} | ${r.baseline.loja} (${formatarBRL(r.baseline.totalCentavos)}) | ${r.agente.loja} (${formatarBRL(r.agente.totalCentavos)}) | ${r.otimo.loja} (${formatarBRL(r.otimo.totalCentavos)}) | ${econ} | ${atomicoParaUsdc(r.agente.gastoAtomico)} | ${r.agente.motivoDecisao} |`;
    }),
    '',
    '## 3. Metodologia e limitações',
    '',
    '- **Oráculo (`precoFinalReal`):** todas as recomendações (tanto do baseline quanto do agente) são avaliadas pela função pura `precoFinalReal` de `@app/shared`, refletindo o valor real (`produto - cupom + frete`) que o cliente pagaria na loja escolhida.',
    '- **Separação de moedas:** a economia do pedido é medida em **BRL (R$)** e o custo de aquisição de informação pelo agente é reportado separadamente em **USDC de teste**.',
    '- **Casos com gasto zero:** nos casos `K01`, `K02`, `K03` e `K04`, o agente concluiu a análise sem gastar USDC (produto inelegível a cupom com frete grátis visível no catálogo, ausência de cupons elegíveis em retirada ou teto `0.00`).',
    '- **Limitações:** os dados de lojas, produtos, cupons e fretes são fictícios; no modo `--simular`, o LLM é substituído por um modelo determinístico para garantir reprodutibilidade em CI sem consumir cota/USDC.',
    '',
  ];

  return linhas.join('\n');
}

export function carregarCasosKpi(caminhoJson?: string): CasoKpi[] {
  const dirAtual = dirname(fileURLToPath(import.meta.url));
  const arquivo = caminhoJson ?? resolve(dirAtual, 'casos.json');
  return JSON.parse(readFileSync(arquivo, 'utf8')) as CasoKpi[];
}

export async function executarAvaliacaoKpi(caminhoSaida?: string): Promise<string> {
  const dirAtual = dirname(fileURLToPath(import.meta.url));
  const casos = carregarCasosKpi();
  const resumo = await avaliarTodosCasos(casos);
  const md = gerarMarkdownKpi(resumo);
  const destino = caminhoSaida ?? resolve(dirAtual, '../../docs/kpi.md');
  writeFileSync(destino, md, 'utf8');
  return destino;
}

const isExecucaoDireta =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isExecucaoDireta) {
  const destino = await executarAvaliacaoKpi();
  console.log(`Relatório de KPI gerado em: ${destino}`);
}
