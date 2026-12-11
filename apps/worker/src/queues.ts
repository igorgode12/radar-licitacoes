/**
 * Nomes das filas do sistema. Cada etapa do pipeline vira uma fila
 * (ver docs/PLANEJAMENTO.md §5).
 */
export const QUEUES = {
  sistema: 'sistema',
  /** Varredura das licitações abertas no PNCP (agendada). */
  coleta: 'coleta',
  /** Itens e documentos de cada licitação (uma tarefa por licitação, com limite de ritmo). */
  detalhes: 'detalhes',
} as const;

export type HeartbeatJob = { enviadoEm: string };
export type ColetaJob = { limitePaginas?: number };
export type DetalheJob = { licitacaoId: number };
