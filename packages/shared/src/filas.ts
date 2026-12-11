/**
 * Filas usadas por mais de um serviço (a API enfileira, o worker processa).
 */
export const FILA_EDITAIS = 'editais';

export type EditalJob = { licitacaoId: number };

/** Um job por licitação: pedir a leitura duas vezes não duplica o trabalho. */
export const idJobEdital = (licitacaoId: number) => `edital-${licitacaoId}`;
