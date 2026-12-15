export interface SaldoOrcamento {
  tetoAtomico: bigint;
  disponivelAtomico: bigint;
  reservadoAtomico: bigint;
  gastoAtomico: bigint;
}

export type ResultadoReserva =
  | {
      ok: true;
      reservaId: string;
      valorAtomico: bigint;
      saldo: SaldoOrcamento;
    }
  | {
      ok: false;
      motivo: 'TETO_INSUFICIENTE' | 'COMPRAS_DESATIVADAS';
      saldo: SaldoOrcamento;
    };

export interface LedgerOrcamento {
  iniciar(tarefaId: string, tetoAtomico: bigint): Promise<SaldoOrcamento>;
  reservar(
    tarefaId: string,
    fornecedorId: string,
    valorAtomico: bigint,
    reservaId?: string,
  ): Promise<ResultadoReserva>;
  confirmar(tarefaId: string, reservaId: string, txHash: string): Promise<SaldoOrcamento>;
  liberar(tarefaId: string, reservaId: string): Promise<SaldoOrcamento>;
  saldo(tarefaId: string): Promise<SaldoOrcamento>;
}
