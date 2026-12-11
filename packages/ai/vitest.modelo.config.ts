import { defineConfig } from 'vitest/config';

/** Testes que usam o modelo de embeddings de verdade (lentos; baixam o modelo na 1ª vez). */
export default defineConfig({
  test: { include: ['src/**/*.modelo-spec.ts'] },
});
