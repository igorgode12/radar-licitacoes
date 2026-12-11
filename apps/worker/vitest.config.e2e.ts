import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Testes ponta a ponta apagam tabelas: localmente usam um banco separado
// (TEST_DATABASE_URL no .env). No CI, sem essa variável, usam DATABASE_URL.
const raizEnv = new URL('../../.env', import.meta.url);
if (existsSync(raizEnv)) process.loadEnvFile(raizEnv);
const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: databaseUrl ? { DATABASE_URL: databaseUrl } : {},
  },
});
