/**
 * Busca híbrida: combina a busca por palavras (full-text do PostgreSQL) com a busca
 * por significado (embeddings) usando Reciprocal Rank Fusion (RRF).
 *
 * RRF soma 1 / (k + posição) de cada lista. É simples, não depende da escala das
 * pontuações de cada método e é o padrão de mercado para busca híbrida.
 */
export interface Classificado {
  id: number;
}

export function fundirRankings<T extends Classificado>(
  listas: T[][],
  opcoes: { k?: number; limite?: number } = {},
): (T & { pontuacao: number })[] {
  const k = opcoes.k ?? 60;
  const pontos = new Map<number, { item: T; pontuacao: number }>();

  for (const lista of listas) {
    lista.forEach((item, posicao) => {
      const atual = pontos.get(item.id) ?? { item, pontuacao: 0 };
      atual.pontuacao += 1 / (k + posicao + 1);
      pontos.set(item.id, atual);
    });
  }

  return [...pontos.values()]
    .sort((a, b) => b.pontuacao - a.pontuacao)
    .slice(0, opcoes.limite ?? 10)
    .map(({ item, pontuacao }) => ({ ...item, pontuacao }));
}
