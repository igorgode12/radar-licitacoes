import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';

/**
 * Variáveis de ambiente comuns a todos os serviços.
 * Validadas na inicialização: se faltar algo, o serviço não sobe
 * e a mensagem diz exatamente o que está errado.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  API_PORT: z.coerce.number().int().positive().default(3001),
  /** Liga/desliga a coleta agendada no worker (útil em desenvolvimento). */
  COLETA_ATIVA: z.stringbool().default(true),
  COLETA_INTERVALO_HORAS: z.coerce.number().positive().default(12),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Procura um arquivo .env no diretório atual ou nos pais (útil no monorepo,
 * onde o .env fica na raiz) e o carrega. Variáveis já definidas no ambiente
 * têm prioridade e não são sobrescritas.
 */
export function loadDotEnvFile(startDir: string = process.cwd()): string | undefined {
  let dir = startDir;
  for (let i = 0; i < 4; i++) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

export function loadEnv(source?: Record<string, string | undefined>): Env {
  if (!source) loadDotEnvFile();
  const result = envSchema.safeParse(source ?? process.env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Variáveis de ambiente inválidas:\n${problems}`);
  }
  return result.data;
}
