import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Testes ponta a ponta apagam tabelas e criam jobs: localmente usam banco e Redis separados
// (TEST_DATABASE_URL e TEST_REDIS_URL no .env). No CI, sem essas variáveis, usam as normais.
const raizEnv = new URL('../../.env', import.meta.url);
if (existsSync(raizEnv)) process.loadEnvFile(raizEnv);
const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const redisUrl = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Os arquivos compartilham o mesmo banco: um de cada vez.
    fileParallelism: false,
    env: {
      ...(databaseUrl && { DATABASE_URL: databaseUrl }),
      ...(redisUrl && { REDIS_URL: redisUrl }),
    },
  },
});
