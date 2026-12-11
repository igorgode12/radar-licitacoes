import { loadEnv } from '@radar/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { configurarModelos, DIMENSOES_EMBEDDING, embeddingsLocais } from './embeddings.js';

/**
 * Teste com o modelo de verdade (baixa ~120 MB na primeira vez).
 * Fica fora do `pnpm test`; rode com `pnpm --filter @radar/ai test:modelo`
 * (de preferência depois de `pnpm modelo:baixar`).
 */
const similaridade = (a: number[], b: number[]) => a.reduce((soma, x, i) => soma + x * b[i]!, 0);

describe('embeddingsLocais (modelo real)', () => {
  beforeAll(() => configurarModelos(loadEnv().MODELOS_DIR));

  it('aproxima textos de mesmo significado, mesmo sem palavras em comum', async () => {
    const [experiencia, prazo, pagamento] = await embeddingsLocais.passagens([
      'A licitante deverá apresentar atestado de capacidade técnica emitido por pessoa jurídica.',
      'O prazo de entrega dos equipamentos é de 30 dias corridos a partir da ordem de fornecimento.',
      'A liquidação e o pagamento ocorrerão em até 10 dias úteis após o aceite da nota fiscal.',
    ]);
    const pergunta = await embeddingsLocais.consulta('preciso comprovar experiência anterior?');
    const quando = await embeddingsLocais.consulta('quando a empresa recebe o dinheiro?');

    expect(experiencia).toHaveLength(DIMENSOES_EMBEDDING);
    expect(similaridade(pergunta, experiencia!)).toBeGreaterThan(similaridade(pergunta, prazo!));
    expect(similaridade(quando, pagamento!)).toBeGreaterThan(similaridade(quando, prazo!));
  }, 300_000);
});
