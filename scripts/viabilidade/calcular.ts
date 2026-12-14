import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type ModoLiquidacao = 'cdp' | 'propria';

export interface HipotesesViabilidade {
  readonly meta: {
    readonly dataConsulta: string;
    readonly regiaoAws: string;
    readonly paridadeUsdcUsd: number;
    readonly endpointSimulado: string;
    readonly precoEndpointUsdc: number;
    readonly volumesMensais: readonly number[];
  };
  readonly seller: {
    readonly facilitadorCdp: {
      readonly franquiaMensalGratuita: number;
      readonly custoPorExcedenteUsd: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly liquidacaoPropria: {
      readonly gasL2UsdPorTx: number;
      readonly dadosL1UsdPorTx: number;
      readonly custoFixoInfraRelayerUsdMes: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly aws: {
      readonly lambdaMemoriaGb: number;
      readonly lambdaDuracaoMediaSegundos: number;
      readonly lambdaRequisicoesPorMilhaoUsd: number;
      readonly lambdaGbSegundoArmUsd: number;
      readonly apiGatewayHttpPorMilhaoUsd: number;
      readonly cloudWatchLogsIngestaoPorGbUsd: number;
      readonly cloudWatchLogsArmazenamentoPorGbMesUsd: number;
      readonly logKbPorConsulta: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly dados: {
      readonly assinaturaFeedCuponsUsdMes: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
  };
  readonly buyer: {
    readonly consultas: {
      readonly gastoMedioPorTarefaUsdc: number;
      readonly assinaturasKmsPorTarefa: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly bedrock: {
      readonly modelo: string;
      readonly tokensEntradaMediosPorTarefa: number;
      readonly tokensSaidaMediosPorTarefa: number;
      readonly precoInputPorMilhaoUsd: number;
      readonly precoOutputPorMilhaoUsd: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly kms: {
      readonly chaveAssimetricaUsdMes: number;
      readonly signPor10MilUsd: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly aws: {
      readonly lambdaWorkerMemoriaGb: number;
      readonly lambdaWorkerDuracaoSegundosPorTarefa: number;
      readonly lambdaApiMemoriaGb: number;
      readonly lambdaApiDuracaoSegundosPorTarefa: number;
      readonly requisicoesApiPorTarefa: number;
      readonly lambdaRequisicoesPorMilhaoUsd: number;
      readonly lambdaGbSegundoArmUsd: number;
      readonly apiGatewayHttpPorMilhaoUsd: number;
      readonly dynamoWruPorTarefa: number;
      readonly dynamoRruPorTarefa: number;
      readonly dynamoWruPorMilhaoUsd: number;
      readonly dynamoRruPorMilhaoUsd: number;
      readonly cognitoMauGratuitos: number;
      readonly cognitoMauExcedenteUsd: number;
      readonly usuariosAtivosMes: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
    readonly economiaReferencia: {
      readonly economiaMediaPorTarefaBrl: number;
      readonly taxaCambioBrlPorUsdIlustrativa: number;
      readonly fonte: string;
      readonly dataConsulta: string;
    };
  };
}

export interface ResultadoExemploDesafio {
  readonly volume: number;
  readonly receitaUsd: number;
  readonly custoFixoUsd: number;
  readonly custoVariavelUsd: number;
  readonly custoFacilitadorUsd: number;
  readonly resultadoUsd: number;
}

export interface ResultadoSellerVolume {
  readonly volume: number;
  readonly modoLiquidacao: ModoLiquidacao;
  readonly receitaUsd: number;
  readonly custoFixoUsd: number;
  readonly custoVariavelAwsUsd: number;
  readonly custoLiquidacaoUsd: number;
  readonly custoVariavelTotalUsd: number;
  readonly custoTotalUsd: number;
  readonly resultadoUsd: number;
  readonly custoPorConsultaUsd: number;
  readonly precoEquilibrioUsd: number;
}

export interface ResultadoBuyerVolume {
  readonly volumeTarefas: number;
  readonly custoConsultasPorTarefaUsd: number;
  readonly custoBedrockPorTarefaUsd: number;
  readonly custoKmsVariavelPorTarefaUsd: number;
  readonly custoAwsVariavelPorTarefaUsd: number;
  readonly custoVariavelPorTarefaUsd: number;
  readonly custoFixoMensalUsd: number;
  readonly custoFixoDiluidoPorTarefaUsd: number;
  readonly custoTotalPorTarefaUsd: number;
  readonly custoTotalMensalUsd: number;
}

const KB_POR_GB = 1024 * 1024;

/**
 * Calcula o custo do facilitador CDP considerando a franquia mensal gratuita.
 */
export function calcularCustoFacilitadorCdp(
  volume: number,
  franquiaMensalGratuita: number,
  custoPorExcedenteUsd: number,
): number {
  if (volume <= 0) {
    return 0;
  }
  const excedente = Math.max(0, volume - franquiaMensalGratuita);
  return excedente * custoPorExcedenteUsd;
}

/**
 * Reproduz a fórmula genérica do exemplo do desafio para validar o cálculo de
 * receita, custo fixo, custo variável (incluindo excedente CDP) e resultado.
 */
export function calcularExemploDesafio(params: {
  readonly volume: number;
  readonly precoUnitarioUsd: number;
  readonly custoFixoUsd: number;
  readonly custoVariavelBaseUnitarioUsd: number;
  readonly franquiaCdp: number;
  readonly custoExcedenteCdpUsd: number;
}): ResultadoExemploDesafio {
  const receitaUsd = params.volume * params.precoUnitarioUsd;
  const custoFacilitadorUsd = calcularCustoFacilitadorCdp(
    params.volume,
    params.franquiaCdp,
    params.custoExcedenteCdpUsd,
  );
  const custoVariavelUsd =
    params.volume * params.custoVariavelBaseUnitarioUsd + custoFacilitadorUsd;
  const resultadoUsd = receitaUsd - params.custoFixoUsd - custoVariavelUsd;

  return {
    volume: params.volume,
    receitaUsd,
    custoFixoUsd: params.custoFixoUsd,
    custoVariavelUsd,
    custoFacilitadorUsd,
    resultadoUsd,
  };
}

/**
 * Calcula o custo unitário de infraestrutura AWS (Lambda ARM64, HTTP API e
 * CloudWatch Logs) por consulta recebida pelo seller em `us-east-1`.
 */
export function calcularCustoAwsSellerPorConsulta(
  aws: HipotesesViabilidade['seller']['aws'],
): number {
  const lambdaReq = aws.lambdaRequisicoesPorMilhaoUsd / 1_000_000;
  const lambdaDuracao =
    aws.lambdaMemoriaGb * aws.lambdaDuracaoMediaSegundos * aws.lambdaGbSegundoArmUsd;
  const apiGw = aws.apiGatewayHttpPorMilhaoUsd / 1_000_000;
  const logGb = aws.logKbPorConsulta / KB_POR_GB;
  const logs =
    logGb * (aws.cloudWatchLogsIngestaoPorGbUsd + aws.cloudWatchLogsArmazenamentoPorGbMesUsd);

  return lambdaReq + lambdaDuracao + apiGw + logs;
}

/**
 * Simula o resultado econômico mensal do seller para um volume e modo de liquidação.
 */
export function calcularCenarioSeller(
  hipoteses: HipotesesViabilidade,
  volume: number,
  modoLiquidacao: ModoLiquidacao,
): ResultadoSellerVolume {
  if (volume <= 0) {
    throw new Error('O volume mensal deve ser maior que zero.');
  }

  const precoUsd = hipoteses.meta.precoEndpointUsdc * hipoteses.meta.paridadeUsdcUsd;
  const receitaUsd = volume * precoUsd;
  const custoAwsUnitario = calcularCustoAwsSellerPorConsulta(hipoteses.seller.aws);
  const custoVariavelAwsUsd = volume * custoAwsUnitario;

  const custoFixoUsd =
    modoLiquidacao === 'cdp'
      ? hipoteses.seller.dados.assinaturaFeedCuponsUsdMes
      : hipoteses.seller.dados.assinaturaFeedCuponsUsdMes +
        hipoteses.seller.liquidacaoPropria.custoFixoInfraRelayerUsdMes;

  const custoLiquidacaoUsd =
    modoLiquidacao === 'cdp'
      ? calcularCustoFacilitadorCdp(
          volume,
          hipoteses.seller.facilitadorCdp.franquiaMensalGratuita,
          hipoteses.seller.facilitadorCdp.custoPorExcedenteUsd,
        )
      : volume *
        (hipoteses.seller.liquidacaoPropria.gasL2UsdPorTx +
          hipoteses.seller.liquidacaoPropria.dadosL1UsdPorTx);

  const custoVariavelTotalUsd = custoVariavelAwsUsd + custoLiquidacaoUsd;
  const custoTotalUsd = custoFixoUsd + custoVariavelTotalUsd;
  const resultadoUsd = receitaUsd - custoTotalUsd;
  const custoVariavelUnitarioEfetivo = custoVariavelTotalUsd / volume;
  const custoPorConsultaUsd = custoTotalUsd / volume;
  const precoEquilibrioUsd = custoFixoUsd / volume + custoVariavelUnitarioEfetivo;

  return {
    volume,
    modoLiquidacao,
    receitaUsd,
    custoFixoUsd,
    custoVariavelAwsUsd,
    custoLiquidacaoUsd,
    custoVariavelTotalUsd,
    custoTotalUsd,
    resultadoUsd,
    custoPorConsultaUsd,
    precoEquilibrioUsd,
  };
}

/**
 * Simula os custos do lado do buyer (consultas x402, inferência Bedrock,
 * custódia/assinaturas KMS e infraestrutura AWS) para um volume mensal de tarefas.
 */
export function calcularCenarioBuyer(
  hipoteses: HipotesesViabilidade,
  volumeTarefas: number,
): ResultadoBuyerVolume {
  if (volumeTarefas <= 0) {
    throw new Error('O volume mensal de tarefas deve ser maior que zero.');
  }

  const { consultas, bedrock, kms, aws } = hipoteses.buyer;
  const custoConsultasPorTarefaUsd =
    consultas.gastoMedioPorTarefaUsdc * hipoteses.meta.paridadeUsdcUsd;

  const custoBedrockPorTarefaUsd =
    (bedrock.tokensEntradaMediosPorTarefa / 1_000_000) * bedrock.precoInputPorMilhaoUsd +
    (bedrock.tokensSaidaMediosPorTarefa / 1_000_000) * bedrock.precoOutputPorMilhaoUsd;

  const custoKmsVariavelPorTarefaUsd =
    consultas.assinaturasKmsPorTarefa * (kms.signPor10MilUsd / 10_000);

  const workerLambdaUsd =
    aws.lambdaRequisicoesPorMilhaoUsd / 1_000_000 +
    aws.lambdaWorkerMemoriaGb *
      aws.lambdaWorkerDuracaoSegundosPorTarefa *
      aws.lambdaGbSegundoArmUsd;

  const apiLambdaUsd =
    aws.requisicoesApiPorTarefa *
    (aws.lambdaRequisicoesPorMilhaoUsd / 1_000_000 +
      aws.lambdaApiMemoriaGb * aws.lambdaApiDuracaoSegundosPorTarefa * aws.lambdaGbSegundoArmUsd);

  const apiGwUsd = aws.requisicoesApiPorTarefa * (aws.apiGatewayHttpPorMilhaoUsd / 1_000_000);

  const dynamoUsd =
    (aws.dynamoWruPorTarefa / 1_000_000) * aws.dynamoWruPorMilhaoUsd +
    (aws.dynamoRruPorTarefa / 1_000_000) * aws.dynamoRruPorMilhaoUsd;

  const custoAwsVariavelPorTarefaUsd = workerLambdaUsd + apiLambdaUsd + apiGwUsd + dynamoUsd;
  const custoVariavelPorTarefaUsd =
    custoConsultasPorTarefaUsd +
    custoBedrockPorTarefaUsd +
    custoKmsVariavelPorTarefaUsd +
    custoAwsVariavelPorTarefaUsd;

  const cognitoExcedenteUsd =
    Math.max(0, aws.usuariosAtivosMes - aws.cognitoMauGratuitos) * aws.cognitoMauExcedenteUsd;
  const custoFixoMensalUsd = kms.chaveAssimetricaUsdMes + cognitoExcedenteUsd;
  const custoFixoDiluidoPorTarefaUsd = custoFixoMensalUsd / volumeTarefas;
  const custoTotalPorTarefaUsd = custoVariavelPorTarefaUsd + custoFixoDiluidoPorTarefaUsd;
  const custoTotalMensalUsd = custoTotalPorTarefaUsd * volumeTarefas;

  return {
    volumeTarefas,
    custoConsultasPorTarefaUsd,
    custoBedrockPorTarefaUsd,
    custoKmsVariavelPorTarefaUsd,
    custoAwsVariavelPorTarefaUsd,
    custoVariavelPorTarefaUsd,
    custoFixoMensalUsd,
    custoFixoDiluidoPorTarefaUsd,
    custoTotalPorTarefaUsd,
    custoTotalMensalUsd,
  };
}

function fmtUsd(valor: number, casas = 2): string {
  const sinal = valor < 0 ? '-' : '';
  return `${sinal}US$ ${Math.abs(valor).toFixed(casas)}`;
}

function fmtResultadoUsd(valor: number): string {
  if (valor > 0) {
    return `+US$ ${valor.toFixed(2)}`;
  }
  if (valor < 0) {
    return `-US$ ${Math.abs(valor).toFixed(2)}`;
  }
  return 'US$ 0.00';
}

/**
 * Gera o documento Markdown completo de viabilidade econômica na Base Mainnet.
 */
export function gerarMarkdownViabilidade(hipoteses: HipotesesViabilidade): string {
  const volumes = hipoteses.meta.volumesMensais;
  const resultadosCdp = volumes.map((v) => calcularCenarioSeller(hipoteses, v, 'cdp'));
  const resultadosPropria = volumes.map((v) => calcularCenarioSeller(hipoteses, v, 'propria'));
  const resultadosBuyer = volumes.map((v) => calcularCenarioBuyer(hipoteses, v));

  const ex100 = calcularExemploDesafio({
    volume: 100,
    precoUnitarioUsd: 0.01,
    custoFixoUsd: 5,
    custoVariavelBaseUnitarioUsd: 0.002,
    franquiaCdp: hipoteses.seller.facilitadorCdp.franquiaMensalGratuita,
    custoExcedenteCdpUsd: hipoteses.seller.facilitadorCdp.custoPorExcedenteUsd,
  });
  const ex10k = calcularExemploDesafio({
    volume: 10_000,
    precoUnitarioUsd: 0.01,
    custoFixoUsd: 5,
    custoVariavelBaseUnitarioUsd: 0.002,
    franquiaCdp: hipoteses.seller.facilitadorCdp.franquiaMensalGratuita,
    custoExcedenteCdpUsd: hipoteses.seller.facilitadorCdp.custoPorExcedenteUsd,
  });

  const custoAwsSellerUnitario = calcularCustoAwsSellerPorConsulta(hipoteses.seller.aws);
  const economiaUsdIlustrativa =
    hipoteses.buyer.economiaReferencia.economiaMediaPorTarefaBrl /
    hipoteses.buyer.economiaReferencia.taxaCambioBrlPorUsdIlustrativa;

  const linhas: string[] = [
    '# Viabilidade Econômica — Base Mainnet Simulada',
    '',
    `> Simulação gerada automaticamente por \`scripts/viabilidade/calcular.ts\` a partir de \`scripts/viabilidade/hipoteses.json\`.`,
    `> **Região AWS:** \`${hipoteses.meta.regiaoAws}\` · **Data de referência dos preços:** \`${hipoteses.meta.dataConsulta}\` · **Paridade:** \`1 USDC = US$ ${hipoteses.meta.paridadeUsdcUsd.toFixed(2)}\``,
    '',
    '## 1. Resumo executivo e validação da fórmula',
    '',
    `- **Endpoint simulado (seller):** \`${hipoteses.meta.endpointSimulado}\` ao preço de **${hipoteses.meta.precoEndpointUsdc.toFixed(2)} USDC** por consulta.`,
    `- **Validação com o exemplo do desafio** (preço \`0,01 USDC\`, fixo \`US$ 5,00\`, variável base \`US$ 0,002\` + facilitador CDP após 1.000 liquidações):`,
    `  - \`100\` vendas/mês → resultado **${fmtResultadoUsd(ex100.resultadoUsd)}**`,
    `  - \`10.000\` vendas/mês → resultado **${fmtResultadoUsd(ex10k.resultadoUsd)}**`,
    '',
    '## 2. Lado do Seller (`POST /loja/cupons/aplicaveis` · 0,03 USDC)',
    '',
    '### 2.1 Com Facilitador CDP (1.000 liquidações grátis/mês, depois US$ 0,001/excedente)',
    '',
    '| Volume mensal | Receita | Custo fixo | Custo variável (AWS + CDP) | Resultado | Custo / consulta | Preço de equilíbrio |',
    '|---:|---:|---:|---:|---:|---:|---:|',
    ...resultadosCdp.map(
      (r) =>
        `| ${r.volume.toLocaleString('pt-BR')} | ${fmtUsd(r.receitaUsd)} | ${fmtUsd(r.custoFixoUsd)} | ${fmtUsd(r.custoVariavelTotalUsd)} | **${fmtResultadoUsd(r.resultadoUsd)}** | ${fmtUsd(r.custoPorConsultaUsd, 5)} | ${fmtUsd(r.precoEquilibrioUsd, 5)} |`,
    ),
    '',
    '### 2.2 Comparativo: Liquidação própria na Base Mainnet (gás L2 + dados L1 + relayer)',
    '',
    '| Volume mensal | Receita | Custo fixo (dados + relayer) | Custo variável (AWS + L2/L1) | Resultado | Custo / consulta | Preço de equilíbrio |',
    '|---:|---:|---:|---:|---:|---:|---:|',
    ...resultadosPropria.map(
      (r) =>
        `| ${r.volume.toLocaleString('pt-BR')} | ${fmtUsd(r.receitaUsd)} | ${fmtUsd(r.custoFixoUsd)} | ${fmtUsd(r.custoVariavelTotalUsd)} | **${fmtResultadoUsd(r.resultadoUsd)}** | ${fmtUsd(r.custoPorConsultaUsd, 5)} | ${fmtUsd(r.precoEquilibrioUsd, 5)} |`,
    ),
    '',
    `- **Custo AWS unitário estimado do seller:** ${fmtUsd(custoAwsSellerUnitario, 6)} por consulta (Lambda ARM64 512 MB · 150 ms, API Gateway HTTP API, CloudWatch Logs 2 KB/consulta).`,
    `- **Interpretação:** a \`1.000\` consultas/mês, o custo fixo mensal do feed de dados (${fmtUsd(hipoteses.seller.dados.assinaturaFeedCuponsUsdMes)}) dilui pouco e o preço de equilíbrio fica próximo de ${fmtUsd(resultadosCdp[0]?.precoEquilibrioUsd ?? 0, 4)}. A \`100.000\` consultas/mês, o custo fixo por consulta cai 100×, o custo marginal fica dominado pelos US$ 0,001 de liquidação e o endpoint opera com margem líquida expressiva a 0,03 USDC.`,
    '',
    '## 3. Lado do Buyer (custo por tarefa vs. economia gerada)',
    '',
    `Cenário base de tarefa útil (medição C1 da F07/F10): **${hipoteses.buyer.consultas.gastoMedioPorTarefaUsdc.toFixed(2)} USDC** em compras x402 (\`0,03\` cupom + \`0,02\` frete), **${String(hipoteses.buyer.consultas.assinaturasKmsPorTarefa)}** assinaturas KMS e modelo \`${hipoteses.buyer.bedrock.modelo}\` (\`${String(hipoteses.buyer.bedrock.tokensEntradaMediosPorTarefa)}\` tokens de entrada / \`${String(hipoteses.buyer.bedrock.tokensSaidaMediosPorTarefa)}\` de saída).`,
    '',
    '| Volume mensal (tarefas) | Consultas x402 | Inferência Bedrock | KMS (`Sign` + chave diluída) | AWS (Lambda/DDB/API) | Custo total / tarefa | Custo total mensal |',
    '|---:|---:|---:|---:|---:|---:|---:|',
    ...resultadosBuyer.map((b) => {
      const kmsTotalTarefa = b.custoKmsVariavelPorTarefaUsd + b.custoFixoDiluidoPorTarefaUsd;
      return `| ${b.volumeTarefas.toLocaleString('pt-BR')} | ${fmtUsd(b.custoConsultasPorTarefaUsd, 4)} | ${fmtUsd(b.custoBedrockPorTarefaUsd, 5)} | ${fmtUsd(kmsTotalTarefa, 5)} | ${fmtUsd(b.custoAwsVariavelPorTarefaUsd, 5)} | **${fmtUsd(b.custoTotalPorTarefaUsd, 4)}** | ${fmtUsd(b.custoTotalMensalUsd)} |`;
    }),
    '',
    `- **Vale a pena comprar a informação?** Com referência preliminar de economia média de **R$ ${hipoteses.buyer.economiaReferencia.economiaMediaPorTarefaBrl.toFixed(2)}** por compra útil (~${fmtUsd(economiaUsdIlustrativa)} a R$ ${hipoteses.buyer.economiaReferencia.taxaCambioBrlPorUsdIlustrativa.toFixed(2)}/US$, valor exato consolidado na F12), o custo total de execução do buyer (~${fmtUsd(resultadosBuyer[1]?.custoTotalPorTarefaUsd ?? 0, 4)} por tarefa em escala) representa menos de 3% da economia obtida — o agente se paga com folga quando a compra evita frete alto ou descobre cupom exclusivo.`,
    '',
    '## 4. Hipóteses, fontes e limitações',
    '',
    '| Componente | Parâmetro adotado | Fonte | Data da consulta |',
    '|---|---|---|---|',
    `| Facilitador CDP | ${String(hipoteses.seller.facilitadorCdp.franquiaMensalGratuita)} grátis/mês; ${fmtUsd(hipoteses.seller.facilitadorCdp.custoPorExcedenteUsd, 3)}/excedente | ${hipoteses.seller.facilitadorCdp.fonte} | ${hipoteses.seller.facilitadorCdp.dataConsulta} |`,
    `| Liquidação própria Base | Gás L2 ${fmtUsd(hipoteses.seller.liquidacaoPropria.gasL2UsdPorTx, 4)} + L1 ${fmtUsd(hipoteses.seller.liquidacaoPropria.dadosL1UsdPorTx, 4)}/tx; relayer ${fmtUsd(hipoteses.seller.liquidacaoPropria.custoFixoInfraRelayerUsdMes)}/mês | ${hipoteses.seller.liquidacaoPropria.fonte} | ${hipoteses.seller.liquidacaoPropria.dataConsulta} |`,
    `| AWS Seller (\`${hipoteses.meta.regiaoAws}\`) | Lambda ARM64 (512 MB, 150 ms), HTTP API, CW Logs 2 KB/req | ${hipoteses.seller.aws.fonte} | ${hipoteses.seller.aws.dataConsulta} |`,
    `| Dados do Seller | Assinatura mensal de feed de cupons: ${fmtUsd(hipoteses.seller.dados.assinaturaFeedCuponsUsdMes)}/mês | ${hipoteses.seller.dados.fonte} | ${hipoteses.seller.dados.dataConsulta} |`,
    `| Bedrock (\`${hipoteses.buyer.bedrock.modelo}\`) | Input ${fmtUsd(hipoteses.buyer.bedrock.precoInputPorMilhaoUsd)}/1M; Output ${fmtUsd(hipoteses.buyer.bedrock.precoOutputPorMilhaoUsd)}/1M | ${hipoteses.buyer.bedrock.fonte} | ${hipoteses.buyer.bedrock.dataConsulta} |`,
    `| AWS KMS (\`${hipoteses.meta.regiaoAws}\`) | Chave assimétrica ${fmtUsd(hipoteses.buyer.kms.chaveAssimetricaUsdMes)}/mês; \`Sign\` ${fmtUsd(hipoteses.buyer.kms.signPor10MilUsd)}/10 mil | ${hipoteses.buyer.kms.fonte} | ${hipoteses.buyer.kms.dataConsulta} |`,
    `| AWS Buyer (\`${hipoteses.meta.regiaoAws}\`) | Worker 6 s, API 4 req/tarefa, DynamoDB On-Demand, Cognito (${String(hipoteses.buyer.aws.usuariosAtivosMes)} MAUs) | ${hipoteses.buyer.aws.fonte} | ${hipoteses.buyer.aws.dataConsulta} |`,
    '',
    '### Limitações explícitas',
    '- **Paridade:** adotada paridade fixa `1 USDC = US$ 1,00`; variação cambial BRL/USD não entra nos cálculos principais (apenas na comparação ilustrativa do buyer).',
    '- **Free Tier AWS:** por conservadorismo, não descontamos o *Always Free Tier* da AWS (Lambda/DynamoDB), considerando apenas a franquia explícita do facilitador CDP (1.000/mês) e os 10.000 MAUs gratuitos do Cognito.',
    '- **Dados fictícios:** o custo do feed de cupons (US$ 20/mês) e o custo de operação de um relayer próprio (US$ 5/mês) são hipóteses explícitas de modelagem.',
    '',
  ];

  return linhas.join('\n');
}

export function carregarHipoteses(caminhoJson?: string): HipotesesViabilidade {
  const dirAtual = dirname(fileURLToPath(import.meta.url));
  const arquivo = caminhoJson ?? resolve(dirAtual, 'hipoteses.json');
  const conteudo = readFileSync(arquivo, 'utf8');
  return JSON.parse(conteudo) as HipotesesViabilidade;
}

export function executarGeracao(caminhoSaida?: string): string {
  const dirAtual = dirname(fileURLToPath(import.meta.url));
  const hipoteses = carregarHipoteses();
  const markdown = gerarMarkdownViabilidade(hipoteses);
  const destino = caminhoSaida ?? resolve(dirAtual, '../../docs/viabilidade-economica.md');
  writeFileSync(destino, markdown, 'utf8');
  return destino;
}

const isExecucaoDireta =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isExecucaoDireta) {
  const destino = executarGeracao();
  console.log(`Relatório gerado em: ${destino}`);
}
