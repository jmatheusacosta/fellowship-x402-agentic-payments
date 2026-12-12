import { randomUUID } from 'node:crypto';
import type { LedgerOrcamento, ResultadoReserva, SaldoOrcamento } from './ledger.js';

interface ReservaInterna {
  fornecedorId: string;
  valorAtomico: bigint;
  estado: 'PENDENTE' | 'CONFIRMADA' | 'LIBERADA';
  txHash?: string;
}

interface EstadoTarefa {
  saldo: SaldoOrcamento;
  reservas: Map<string, ReservaInterna>;
}

function clonarSaldo(s: SaldoOrcamento): SaldoOrcamento {
  return { ...s };
}

/** Implementação em memória do ledger de orçamento com garantia da invariante de saldo. */
export class LedgerOrcamentoMemoria implements LedgerOrcamento {
  private readonly tarefas = new Map<string, EstadoTarefa>();

  iniciar(tarefaId: string, tetoAtomico: bigint): Promise<SaldoOrcamento> {
    if (tetoAtomico < 0n) {
      throw new RangeError('Teto de orçamento não pode ser negativo');
    }
    if (this.tarefas.has(tarefaId)) {
      throw new Error(`Tarefa "${tarefaId}" já iniciada no ledger`);
    }
    const saldo: SaldoOrcamento = {
      tetoAtomico,
      disponivelAtomico: tetoAtomico,
      reservadoAtomico: 0n,
      gastoAtomico: 0n,
    };
    this.tarefas.set(tarefaId, { saldo, reservas: new Map() });
    return Promise.resolve(clonarSaldo(saldo));
  }

  reservar(
    tarefaId: string,
    fornecedorId: string,
    valorAtomico: bigint,
    reservaId = randomUUID(),
  ): Promise<ResultadoReserva> {
    if (valorAtomico <= 0n) {
      throw new RangeError('Valor da reserva deve ser positivo');
    }
    const estado = this.obterEstado(tarefaId);
    const { saldo } = estado;

    if (saldo.tetoAtomico === 0n) {
      return Promise.resolve({
        ok: false,
        motivo: 'COMPRAS_DESATIVADAS',
        saldo: clonarSaldo(saldo),
      });
    }

    if (saldo.disponivelAtomico < valorAtomico) {
      return Promise.resolve({
        ok: false,
        motivo: 'TETO_INSUFICIENTE',
        saldo: clonarSaldo(saldo),
      });
    }

    if (estado.reservas.has(reservaId)) {
      throw new Error(`Reserva "${reservaId}" já existe na tarefa "${tarefaId}"`);
    }

    saldo.disponivelAtomico -= valorAtomico;
    saldo.reservadoAtomico += valorAtomico;
    estado.reservas.set(reservaId, {
      fornecedorId,
      valorAtomico,
      estado: 'PENDENTE',
    });

    return Promise.resolve({
      ok: true,
      reservaId,
      valorAtomico,
      saldo: clonarSaldo(saldo),
    });
  }

  confirmar(tarefaId: string, reservaId: string, txHash: string): Promise<SaldoOrcamento> {
    const estado = this.obterEstado(tarefaId);
    const reserva = estado.reservas.get(reservaId);
    if (reserva?.estado !== 'PENDENTE') {
      throw new Error(`Reserva "${reservaId}" não está PENDENTE para confirmação`);
    }

    reserva.estado = 'CONFIRMADA';
    reserva.txHash = txHash;
    estado.saldo.reservadoAtomico -= reserva.valorAtomico;
    estado.saldo.gastoAtomico += reserva.valorAtomico;
    return Promise.resolve(clonarSaldo(estado.saldo));
  }

  liberar(tarefaId: string, reservaId: string): Promise<SaldoOrcamento> {
    const estado = this.obterEstado(tarefaId);
    const reserva = estado.reservas.get(reservaId);
    if (reserva?.estado !== 'PENDENTE') {
      throw new Error(`Reserva "${reservaId}" não está PENDENTE para liberação`);
    }

    reserva.estado = 'LIBERADA';
    estado.saldo.reservadoAtomico -= reserva.valorAtomico;
    estado.saldo.disponivelAtomico += reserva.valorAtomico;
    return Promise.resolve(clonarSaldo(estado.saldo));
  }

  saldo(tarefaId: string): Promise<SaldoOrcamento> {
    return Promise.resolve(clonarSaldo(this.obterEstado(tarefaId).saldo));
  }

  private obterEstado(tarefaId: string): EstadoTarefa {
    const estado = this.tarefas.get(tarefaId);
    if (!estado) {
      throw new Error(`Tarefa "${tarefaId}" não encontrada no ledger`);
    }
    return estado;
  }
}
