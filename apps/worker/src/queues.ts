/**
 * Nomes das filas do sistema. Cada etapa do pipeline de IA vira uma fila
 * (ver docs/PLANEJAMENTO.md §5). Na fase 0 só existe a fila "sistema",
 * usada para provar que a infraestrutura de filas funciona.
 */
export const QUEUES = {
  sistema: 'sistema',
  // fase 1+: coleta, documentos, triagem, analise, alertas
} as const;

export type HeartbeatJob = { enviadoEm: string };
