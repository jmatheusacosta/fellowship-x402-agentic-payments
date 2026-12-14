import { describe, expect, it } from 'vitest';
import {
  calcularCenarioBuyer,
  calcularCenarioSeller,
  calcularCustoAwsSellerPorConsulta,
  calcularCustoFacilitadorCdp,
  calcularExemploDesafio,
  carregarHipoteses,
  gerarMarkdownViabilidade,
} from './calcular.js';

describe('modelo de viabilidade econômica', () => {
  const hipoteses = carregarHipoteses();

  describe('exemplo numérico do desafio', () => {
    it('reproduz -US$ 4,20 em 100 vendas e +US$ 66,00 em 10.000 vendas com CDP', () => {
      const r100 = calcularExemploDesafio({
        volume: 100,
        precoUnitarioUsd: 0.01,
        custoFixoUsd: 5,
        custoVariavelBaseUnitarioUsd: 0.002,
        franquiaCdp: 1000,
        custoExcedenteCdpUsd: 0.001,
      });
      const r10k = calcularExemploDesafio({
        volume: 10_000,
        precoUnitarioUsd: 0.01,
        custoFixoUsd: 5,
        custoVariavelBaseUnitarioUsd: 0.002,
        franquiaCdp: 1000,
        custoExcedenteCdpUsd: 0.001,
      });

      expect(r100.custoFacilitadorUsd).toBe(0);
      expect(r100.resultadoUsd).toBeCloseTo(-4.2, 6);

      expect(r10k.custoFacilitadorUsd).toBeCloseTo(9.0, 6);
      expect(r10k.resultadoUsd).toBeCloseTo(66.0, 6);
    });

    it('retorna zero no facilitador CDP para volume menor ou igual a zero ou dentro da franquia', () => {
      expect(calcularCustoFacilitadorCdp(0, 1000, 0.001)).toBe(0);
      expect(calcularCustoFacilitadorCdp(1000, 1000, 0.001)).toBe(0);
      expect(calcularCustoFacilitadorCdp(1001, 1000, 0.001)).toBeCloseTo(0.001, 6);
    });
  });

  describe('lado do seller', () => {
    it('calcula receita, custos, resultado e preço de equilíbrio em 1.000 e 100.000 consultas (CDP)', () => {
      const c1k = calcularCenarioSeller(hipoteses, 1000, 'cdp');
      const c100k = calcularCenarioSeller(hipoteses, 100_000, 'cdp');

      expect(c1k.receitaUsd).toBeCloseTo(30, 6);
      expect(c1k.custoLiquidacaoUsd).toBe(0);
      expect(c1k.precoEquilibrioUsd).toBeCloseTo(
        c1k.custoFixoUsd / 1000 + c1k.custoVariavelTotalUsd / 1000,
        8,
      );

      expect(c100k.receitaUsd).toBeCloseTo(3000, 6);
      expect(c100k.custoLiquidacaoUsd).toBeCloseTo(99, 6);
      expect(c100k.resultadoUsd).toBeGreaterThan(2800);
      expect(c100k.precoEquilibrioUsd).toBeLessThan(c1k.precoEquilibrioUsd);
    });

    it('calcula liquidação própria com gás L2 + dados L1 + relayer fixo', () => {
      const p1k = calcularCenarioSeller(hipoteses, 1000, 'propria');
      expect(p1k.custoFixoUsd).toBeCloseTo(
        hipoteses.seller.dados.assinaturaFeedCuponsUsdMes +
          hipoteses.seller.liquidacaoPropria.custoFixoInfraRelayerUsdMes,
        6,
      );
      expect(p1k.custoLiquidacaoUsd).toBeCloseTo(1.0, 6);
      expect(calcularCustoAwsSellerPorConsulta(hipoteses.seller.aws)).toBeGreaterThan(0);
    });

    it('rejeita volume menor ou igual a zero', () => {
      expect(() => calcularCenarioSeller(hipoteses, 0, 'cdp')).toThrow();
    });
  });

  describe('lado do buyer', () => {
    it('decompõe consultas x402, Bedrock, KMS e AWS por tarefa', () => {
      const b1k = calcularCenarioBuyer(hipoteses, 1000);
      const b100k = calcularCenarioBuyer(hipoteses, 100_000);

      expect(b1k.custoConsultasPorTarefaUsd).toBeCloseTo(0.05, 6);
      expect(b1k.custoBedrockPorTarefaUsd).toBeCloseTo(
        (4500 / 1_000_000) * 1.1 + (850 / 1_000_000) * 5.5,
        8,
      );
      expect(b1k.custoKmsVariavelPorTarefaUsd).toBeCloseTo(2 * (0.15 / 10_000), 8);
      expect(b1k.custoFixoMensalUsd).toBeCloseTo(1.0, 6);
      expect(b100k.custoFixoDiluidoPorTarefaUsd).toBeCloseTo(0.00001, 8);
      expect(b100k.custoTotalPorTarefaUsd).toBeLessThan(b1k.custoTotalPorTarefaUsd);
    });

    it('rejeita volume de tarefas menor ou igual a zero', () => {
      expect(() => calcularCenarioBuyer(hipoteses, -10)).toThrow();
    });
  });

  describe('geração de relatório Markdown', () => {
    it('inclui seções obrigatórias, volumes e fontes com data', () => {
      const md = gerarMarkdownViabilidade(hipoteses);
      expect(md).toContain('POST /loja/cupons/aplicaveis');
      expect(md).toContain('1.000');
      expect(md).toContain('100.000');
      expect(md).toContain('Preço de equilíbrio');
      expect(md).toContain('Lado do Buyer');
      expect(md).toContain('2026-12-14');
      expect(md).toContain('https://docs.cdp.coinbase.com/x402/seller/facilitator');
    });
  });
});
