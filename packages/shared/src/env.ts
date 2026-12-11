import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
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
  /** Onde os PDFs baixados ficam guardados. Caminho relativo = a partir da raiz do projeto. */
  ARQUIVOS_DIR: z.string().min(1).default('data/arquivos'),
  /** Onde o modelo de embeddings (gratuito, ~120 MB) fica guardado depois de baixado. */
  MODELOS_DIR: z.string().min(1).default('data/modelos'),
  /** Chave da API do Claude. Sem ela, a ficha e o chat ficam desligados (o resto funciona). */
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((valor) => valor?.trim() || undefined),
  /** Teto de gasto com o LLM por dia, em dólares. Passou disso, novas chamadas são recusadas. */
  IA_LIMITE_DIARIO_USD: z.coerce.number().nonnegative().default(1),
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
  const arquivoEnv = source ? undefined : loadDotEnvFile();
  const result = envSchema.safeParse(source ?? process.env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Variáveis de ambiente inválidas:\n${problems}`);
  }
  const raiz = arquivoEnv ? dirname(arquivoEnv) : process.cwd();
  const env = result.data;
  if (!isAbsolute(env.ARQUIVOS_DIR)) env.ARQUIVOS_DIR = resolve(raiz, env.ARQUIVOS_DIR);
  if (!isAbsolute(env.MODELOS_DIR)) env.MODELOS_DIR = resolve(raiz, env.MODELOS_DIR);
  return env;
}
