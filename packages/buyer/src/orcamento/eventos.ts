export type MotivoBloqueio =
  | 'TETO_INSUFICIENTE'
  | 'COMPRAS_DESATIVADAS'
  | 'REDE_INVALIDA'
  | 'ATIVO_INVALIDO'
  | 'DESTINATARIO_INVALIDO'
  | 'VALOR_DIVERGENTE'
  | 'FORNECEDOR_DESCONHECIDO';

export type TipoEventoTarefa =
  | 'TAREFA_CRIADA'
  | 'CATALOGO_CONSULTADO'
  | 'DECISAO_AGENTE'
  | 'PAGAMENTO_AUTORIZADO'
  | 'PAGAMENTO_BLOQUEADO'
  | 'PAGAMENTO_CONFIRMADO'
  | 'PAGAMENTO_FALHOU'
  | 'RESPOSTA_FINAL'
  | 'ERRO';

export interface EventoTarefa {
  tipo: TipoEventoTarefa;
  timestamp: string;
  detalhes: Record<string, unknown>;
}

export interface RegistroEventos {
  registrar(
    tarefaId: string,
    tipo: TipoEventoTarefa,
    detalhes: Record<string, unknown>,
  ): Promise<void>;
  listar(tarefaId: string): Promise<EventoTarefa[]>;
}

/** Registro de eventos em memória para testes unitários e execução local. */
export class RegistroEventosMemoria implements RegistroEventos {
  private readonly porTarefa = new Map<string, EventoTarefa[]>();

  registrar(
    tarefaId: string,
    tipo: TipoEventoTarefa,
    detalhes: Record<string, unknown>,
  ): Promise<void> {
    const lista = this.porTarefa.get(tarefaId) ?? [];
    lista.push({
      tipo,
      timestamp: new Date().toISOString(),
      detalhes,
    });
    this.porTarefa.set(tarefaId, lista);
    return Promise.resolve();
  }

  listar(tarefaId: string): Promise<EventoTarefa[]> {
    return Promise.resolve([...(this.porTarefa.get(tarefaId) ?? [])]);
  }
}
