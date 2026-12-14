import { describe, expect, it } from 'vitest';
import {
  avaliarTodosCasos,
  carregarCasosKpi,
  escolherLojaBaseline,
  escolherLojaOtima,
  gerarMarkdownKpi,
} from './avaliar.js';

describe('avaliação do KPI nos 20 carrinhos', () => {
  const casos = carregarCasosKpi();

  it('carrega exatamente 20 carrinhos simulados com IDs únicos', () => {
    expect(casos).toHaveLength(20);
    const ids = new Set(casos.map((c) => c.id));
    expect(ids.size).toBe(20);
  });

  it('identifica baseline por menor etiqueta e ótimo pelo oráculo', () => {
    const k10 = casos.find((c) => c.id === 'K10');
    expect(k10).toBeDefined();
    if (!k10) {
      throw new Error('Caso K10 não encontrado');
    }
    expect(escolherLojaBaseline(k10)).toBe('loja-b');
    expect(escolherLojaOtima(k10).loja).toBe('loja-a');
  });

  it('demonstra economia média do agente sobre o baseline e inclui casos com gasto zero', async () => {
    const resumo = await avaliarTodosCasos(casos);

    expect(resumo.resultados).toHaveLength(20);
    expect(resumo.mediaAgenteCentavos).toBeLessThan(resumo.mediaBaselineCentavos);
    expect(resumo.economiaMediaCentavos).toBeGreaterThan(0);
    expect(resumo.casosGastoZero).toBeGreaterThanOrEqual(4);
    expect(resumo.acertosOtimo).toBe(20);
    expect(resumo.totalGastoAtomico).toBeGreaterThan(0n);

    const md = gerarMarkdownKpi(resumo);
    expect(md).toContain('Nos mesmos 20 carrinhos simulados');
    expect(md).toContain('K01');
    expect(md).toContain('K20');
    expect(md).toContain('Metodologia e limitações');
  });

  it('rejeita lista vazia de casos', async () => {
    await expect(avaliarTodosCasos([])).rejects.toThrow();
  });
});
