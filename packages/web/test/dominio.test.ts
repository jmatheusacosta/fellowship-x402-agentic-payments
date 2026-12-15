import { describe, expect, it } from 'vitest';
import type { DetalhesTarefaWeb } from '../src/api.js';
import { CENARIOS_RAPIDOS } from '../src/dominio/cenarios.js';
import { calcularEstadoOrcamento, formatarUsdcDeAtomico } from '../src/dominio/orcamento-ui.js';
import { extrairResumoDecisao } from '../src/dominio/resumo-decisao.js';
import { calcularStepperX402, mapearEventoX402 } from '../src/dominio/timeline-x402.js';

describe('Domínio UI: cenarios.ts', () => {
  it('expõe os 5 cenários canônicos com C2 abrindo opções avançadas', () => {
    expect(CENARIOS_RAPIDOS.map((c) => c.id)).toEqual(['C1', 'C1b', 'C1c', 'C3', 'C2']);
    const c2 = CENARIOS_RAPIDOS.find((c) => c.id === 'C2');
    expect(c2?.tetoSugeridoUsdc).toBe('0.03');
    expect(c2?.abrirAvancadas).toBe(true);
  });
});

describe('Domínio UI: orcamento-ui.ts', () => {
  it('formata unidades atômicas para USDC sem perda de precisão', () => {
    expect(formatarUsdcDeAtomico('0')).toBe('0');
    expect(formatarUsdcDeAtomico('50000')).toBe('0.05');
    expect(formatarUsdcDeAtomico('1000000')).toBe('1');
    expect(formatarUsdcDeAtomico('invalido')).toBe('0');
  });

  it('trata teto zero sem divisão por zero nem NaN', () => {
    const res = calcularEstadoOrcamento({
      tetoAtomico: '0',
      gastoAtomico: '0',
      reservadoAtomico: '0',
      disponivelAtomico: '0',
    });
    expect(res.estado).toBe('DESATIVADO');
    expect(res.pctGasto).toBe(0);
    expect(res.pctReservado).toBe(0);
    expect(res.pctDisponivel).toBe(0);
  });

  it('calcula estados DISPONIVEL, LIMITE_PROXIMO e ESGOTADO com reservado', () => {
    const disp = calcularEstadoOrcamento({
      tetoAtomico: '50000',
      gastoAtomico: '10000',
      reservadoAtomico: '20000',
      disponivelAtomico: '20000',
    });
    expect(disp.estado).toBe('DISPONIVEL');
    expect(disp.pctGasto).toBe(20);
    expect(disp.pctReservado).toBe(40);
    expect(disp.pctDisponivel).toBe(40);

    const prox = calcularEstadoOrcamento({
      tetoAtomico: '50000',
      gastoAtomico: '30000',
      reservadoAtomico: '10000',
      disponivelAtomico: '10000',
    });
    expect(prox.estado).toBe('LIMITE_PROXIMO');

    const esgotado = calcularEstadoOrcamento({
      tetoAtomico: '50000',
      gastoAtomico: '50000',
      reservadoAtomico: '0',
      disponivelAtomico: '0',
    });
    expect(esgotado.estado).toBe('ESGOTADO');
  });
});

describe('Domínio UI: timeline-x402.ts', () => {
  it('traduz eventos x402 com links BaseScan e motivos de bloqueio', () => {
    const confirmado = mapearEventoX402({
      tipo: 'PAGAMENTO_CONFIRMADO',
      timestamp: '2026-12-14T15:00:05Z',
      detalhes: { fornecedorId: 'loja-cupons', valorAtomico: '30000', txHash: '0xabc123' },
    });
    expect(confirmado.categoria).toBe('pagamento_confirmado');
    expect(confirmado.valorUsdc).toBe('0.03');
    expect(confirmado.urlBaseScan).toBe('https://sepolia.basescan.org/tx/0xabc123');

    const bloqueado = mapearEventoX402({
      tipo: 'PAGAMENTO_BLOQUEADO',
      timestamp: '2026-12-14T15:00:08Z',
      detalhes: { motivo: 'TETO_INSUFICIENTE' },
    });
    expect(bloqueado.destaqueAlerta).toBe(true);
    expect(bloqueado.detalhe).toContain('antes da assinatura KMS');

    const calc = mapearEventoX402({
      tipo: 'DECISAO_AGENTE',
      timestamp: '2026-12-14T15:00:09Z',
      detalhes: {
        ferramenta: 'calcular_preco_final',
        entrada: {
          loja: 'loja-b',
          subtotalCentavos: 20000,
          descontoCentavos: 2000,
          freteCentavos: 2800,
        },
      },
    });
    expect(calc.categoria).toBe('calculo');
    expect(calc.detalhe).toContain('R$ 208,00');

    const x402 = mapearEventoX402({
      tipo: 'DECISAO_AGENTE',
      timestamp: '2026-12-14T15:00:02Z',
      detalhes: { ferramenta: 'comprar_cotacao_frete' },
    });
    expect(x402.categoria).toBe('x402_oferta');
    expect(x402.valorUsdc).toBe('0.02');

    expect(
      mapearEventoX402({
        tipo: 'TAREFA_CRIADA',
        timestamp: '2026-12-14T15:00:00Z',
        detalhes: {},
      }).categoria,
    ).toBe('inicio');

    expect(
      mapearEventoX402({
        tipo: 'DECISAO_AGENTE',
        timestamp: '2026-12-14T15:00:01Z',
        detalhes: { ferramenta: 'consultar_catalogo' },
      }).categoria,
    ).toBe('gratuito');

    expect(
      mapearEventoX402({
        tipo: 'DECISAO_AGENTE',
        timestamp: '2026-12-14T15:00:01Z',
        detalhes: { ferramenta: 'listar_ofertas_pagas' },
      }).categoria,
    ).toBe('gratuito');

    expect(
      mapearEventoX402({
        tipo: 'PAGAMENTO_AUTORIZADO',
        timestamp: '2026-12-14T15:00:04Z',
        detalhes: { fornecedorId: 'loja-cupons', valorAtomico: '30000' },
      }).valorUsdc,
    ).toBe('0.03');

    expect(
      mapearEventoX402({
        tipo: 'PAGAMENTO_FALHOU',
        timestamp: '2026-12-14T15:00:05Z',
        detalhes: { motivo: 'REDE' },
      }).categoria,
    ).toBe('pagamento_falhou');

    expect(
      mapearEventoX402({
        tipo: 'ERRO',
        timestamp: '2026-12-14T15:00:06Z',
        detalhes: { mensagem: 'Timeout' },
      }).destaqueAlerta,
    ).toBe(true);

    expect(
      mapearEventoX402({
        tipo: 'RESPOSTA_FINAL',
        timestamp: '2026-12-14T15:00:07Z',
        detalhes: {},
      }).categoria,
    ).toBe('conclusao');

    expect(
      mapearEventoX402({
        tipo: 'EVENTO_DESCONHECIDO',
        timestamp: 'invalido',
        detalhes: {},
      }).horario,
    ).toBe('--:--:--');
  });

  it('calcula stepper para fluxo completo, gasto zero, bloqueado e falha', () => {
    const stepperZero = calcularStepperX402(
      [{ tipo: 'CATALOGO_CONSULTADO', timestamp: '2026-12-14T15:00:01Z', detalhes: {} }],
      'CONCLUIDA',
    );
    expect(stepperZero.find((s) => s.id === 'liquidacao')?.status).toBe('pulada');

    const stepperBloq = calcularStepperX402(
      [{ tipo: 'PAGAMENTO_BLOQUEADO', timestamp: '2026-12-14T15:00:01Z', detalhes: {} }],
      'CONCLUIDA',
    );
    expect(stepperBloq.find((s) => s.id === 'liquidacao')?.status).toBe('bloqueada');

    const stepperFalha = calcularStepperX402(
      [{ tipo: 'PAGAMENTO_CONFIRMADO', timestamp: '2026-12-14T15:00:01Z', detalhes: {} }],
      'FALHOU',
    );
    expect(stepperFalha.find((s) => s.id === 'liquidacao')?.status).toBe('concluida');
    expect(stepperFalha.find((s) => s.id === 'recomendacao')?.status).toBe('bloqueada');
  });
});

describe('Domínio UI: resumo-decisao.ts', () => {
  it('extrai economia real quando há cálculos e respeita regra de honestidade', () => {
    const tarefaComCalculo: DetalhesTarefaWeb = {
      tarefaId: 't-1',
      pedido: 'fone',
      status: 'CONCLUIDA',
      tetoUsdc: '0.05',
      gastoUsdc: '0.05',
      tetoAtomico: '50000',
      disponivelAtomico: '0',
      reservadoAtomico: '0',
      gastoAtomico: '50000',
      criadoEm: '2026-12-14T15:00:00Z',
      atualizadoEm: '2026-12-14T15:00:08Z',
      resposta: 'Recomendação: Loja Aurora vence por R$ 200,00.',
      eventos: [
        {
          tipo: 'PAGAMENTO_CONFIRMADO',
          timestamp: '2026-12-14T15:00:03Z',
          detalhes: { valorAtomico: '30000' },
        },
        {
          tipo: 'DECISAO_AGENTE',
          timestamp: '2026-12-14T15:00:06Z',
          detalhes: {
            ferramenta: 'calcular_preco_final',
            entrada: {
              loja: 'loja-a',
              subtotalCentavos: 20000,
              descontoCentavos: 0,
              freteCentavos: 0,
            },
          },
        },
        {
          tipo: 'DECISAO_AGENTE',
          timestamp: '2026-12-14T15:00:07Z',
          detalhes: {
            ferramenta: 'calcular_preco_final',
            entrada: {
              loja: 'loja-b',
              subtotalCentavos: 20000,
              descontoCentavos: 2000,
              freteCentavos: 2800,
            },
          },
        },
      ],
    };

    const resumo = extrairResumoDecisao(tarefaComCalculo);
    expect(resumo.lojaRecomendada).toBe('Loja Aurora (A)');
    expect(resumo.precoFinalCentavos).toBe(20000);
    expect(resumo.economiaCentavos).toBe(800);
    expect(resumo.resumoEconomiaLabel).toContain('R$ 8,00');

    const tarefaGenerica: DetalhesTarefaWeb = {
      ...tarefaComCalculo,
      gastoUsdc: '0',
      resposta: 'Resposta genérica sem tabela.',
      eventos: [],
    };
    const resumoGen = extrairResumoDecisao(tarefaGenerica);
    expect(resumoGen.precoFinalCentavos).toBeUndefined();
    expect(resumoGen.economiaCentavos).toBeUndefined();
    expect(resumoGen.resumoEconomiaLabel).toContain('R$ 0 em consultas pagas');

    expect(
      extrairResumoDecisao({
        ...tarefaGenerica,
        resposta: 'Loja B vence por R$ 195,00',
      }).lojaRecomendada,
    ).toBe('Loja Boreal (B)');
    expect(
      extrairResumoDecisao({
        ...tarefaGenerica,
        resposta: 'Loja C vence por R$ 182,75',
      }).lojaRecomendada,
    ).toBe('Loja Cometa (C)');
  });
});
