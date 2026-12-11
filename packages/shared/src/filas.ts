/**
 * Filas usadas por mais de um serviço (a API enfileira, o worker processa).
 */
export const FILA_EDITAIS = 'editais';

export type EditalJob = { licitacaoId: number };

/** Um job por licitação: pedir a leitura duas vezes não duplica o trabalho. */
export const idJobEdital = (licitacaoId: number) => `edital-${licitacaoId}`;

/** Geração da ficha do edital pelo LLM (uma por licitação). */
export const FILA_ANALISES = 'analises';

export type AnaliseJob = { licitacaoId: number };

export const idJobAnalise = (licitacaoId: number) => `analise-${licitacaoId}`;

/** Onde a geração da ficha está, para a tela mostrar enquanto o usuário espera. */
export type ProgressoAnalise = {
  etapa: 'lendo_edital' | 'preparando' | 'analisando';
  paginas?: number;
};

/**
 * Match entre empresas e licitações: indexar licitações novas (grátis, embeddings locais)
 * e comparar com o perfil de cada empresa (triagem pelo LLM só nas mais parecidas).
 */
export const FILA_MATCH = 'match';

export type MatchJob = { tipo: 'empresa'; empresaId: number } | { tipo: 'rodada' };

export const idJobMatchEmpresa = (empresaId: number) => `match-empresa-${empresaId}`;
