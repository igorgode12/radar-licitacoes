import { describe, expect, it } from 'vitest';
import { fundirRankings } from './busca.js';

describe('fundirRankings (RRF)', () => {
  it('sobe quem aparece bem nas duas listas', () => {
    const palavras = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const significado = [{ id: 3 }, { id: 2 }, { id: 9 }];

    const ids = fundirRankings([palavras, significado]).map((r) => r.id);

    expect(ids.slice(0, 2).sort()).toEqual([2, 3]);
    expect(ids).toContain(9);
    expect(ids).toHaveLength(4);
  });

  it('respeita o limite e ordena por pontuação decrescente', () => {
    const resultado = fundirRankings([[{ id: 1 }, { id: 2 }, { id: 3 }]], { limite: 2 });
    expect(resultado.map((r) => r.id)).toEqual([1, 2]);
    expect(resultado[0]!.pontuacao).toBeGreaterThan(resultado[1]!.pontuacao);
  });

  it('funciona com uma lista vazia (ex.: busca por palavras sem resultado)', () => {
    expect(fundirRankings([[], [{ id: 5 }]]).map((r) => r.id)).toEqual([5]);
  });
});
