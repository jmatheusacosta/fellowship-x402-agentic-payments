import { describe, expect, it } from 'vitest';
import { RegistroEventosMemoria } from '../src/orcamento/eventos.js';
import { LedgerOrcamentoMemoria } from '../src/orcamento/ledger-memoria.js';

describe('orcamento/ledger-memoria', () => {
  it('reserva 0.03 e 0.02 dentro do teto 0.05 e confirma gastos mantendo a invariante', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    await ledger.iniciar('t1', 50000n);

    const r1 = await ledger.reservar('t1', 'loja-cupons-aplicaveis', 30000n);
    expect(r1.ok).toBe(true);
    if (!r1.ok) throw new Error('esperava reserva ok');

    const r2 = await ledger.reservar('t1', 'entregas-cotacoes', 20000n);
    expect(r2.ok).toBe(true);
    if (!r2.ok) throw new Error('esperava reserva ok');

    expect(r2.saldo).toEqual({
      tetoAtomico: 50000n,
      disponivelAtomico: 0n,
      reservadoAtomico: 50000n,
      gastoAtomico: 0n,
    });

    await ledger.confirmar('t1', r1.reservaId, '0xtx1');
    const final = await ledger.confirmar('t1', r2.reservaId, '0xtx2');
    expect(final).toEqual({
      tetoAtomico: 50000n,
      disponivelAtomico: 0n,
      reservadoAtomico: 0n,
      gastoAtomico: 50000n,
    });
  });

  it('libera reserva quando pagamento falha e devolve saldo disponível', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    await ledger.iniciar('t2', 30000n);

    const r1 = await ledger.reservar('t2', 'loja-cupons-aplicaveis', 30000n);
    if (!r1.ok) throw new Error('esperava reserva ok');

    const aposLiberar = await ledger.liberar('t2', r1.reservaId);
    expect(aposLiberar).toEqual({
      tetoAtomico: 30000n,
      disponivelAtomico: 30000n,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
    });
  });

  it('bloqueia com COMPRAS_DESATIVADAS quando teto é zero', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    await ledger.iniciar('t0', 0n);

    const res = await ledger.reservar('t0', 'agregador-cupons', 10000n);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.motivo).toBe('COMPRAS_DESATIVADAS');
    }
  });

  it('mantém a invariante em reservas concorrentes com Promise.all', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    await ledger.iniciar('tc', 30000n);

    const resultados = await Promise.all([
      ledger.reservar('tc', 'f1', 20000n),
      ledger.reservar('tc', 'f2', 20000n),
    ]);

    const aprovadas = resultados.filter((r) => r.ok);
    const bloqueadas = resultados.filter((r) => !r.ok);
    expect(aprovadas).toHaveLength(1);
    expect(bloqueadas).toHaveLength(1);

    const s = await ledger.saldo('tc');
    expect(s.disponivelAtomico + s.reservadoAtomico + s.gastoAtomico).toBe(s.tetoAtomico);
    expect(s.disponivelAtomico).toBe(10000n);
  });

  it('registra e lista eventos de auditoria em memória', async () => {
    const eventos = new RegistroEventosMemoria();
    await eventos.registrar('t1', 'PAGAMENTO_AUTORIZADO', { valorAtomico: '10000' });
    const lista = await eventos.listar('t1');
    expect(lista).toHaveLength(1);
    expect(lista[0]?.tipo).toBe('PAGAMENTO_AUTORIZADO');
    expect(await eventos.listar('sem-eventos')).toEqual([]);
  });

  it('rejeita operações inválidas no ledger em memória', async () => {
    const ledger = new LedgerOrcamentoMemoria();
    expect(() => ledger.iniciar('t-neg', -1n)).toThrow();
    await ledger.iniciar('t-dup', 10_000n);
    expect(() => ledger.iniciar('t-dup', 10_000n)).toThrow();
    expect(() => ledger.reservar('t-dup', 'seller', 0n)).toThrow();
    expect(() => ledger.saldo('t-inexistente')).toThrow();
    expect(() => ledger.confirmar('t-dup', 'r-inexistente', '0x1')).toThrow();
    expect(() => ledger.liberar('t-dup', 'r-inexistente')).toThrow();

    const r1 = await ledger.reservar('t-dup', 'seller', 5_000n);
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      await ledger.confirmar('t-dup', r1.reservaId, '0x1');
      expect(() => ledger.confirmar('t-dup', r1.reservaId, '0x2')).toThrow();
      expect(() => ledger.liberar('t-dup', r1.reservaId)).toThrow();
    }
  });
});
