import { sql } from 'drizzle-orm';
import type { Database } from './client.js';

/** Quanto foi gasto com o LLM (fichas, perguntas e triagens de empresas) desde `desde`, em dólares. */
export async function gastoComIaDesde(db: Database, desde: Date): Promise<number> {
  const linhas = (await db.execute(sql`
    select coalesce(sum(custo_usd), 0)::float8 as total from (
      select custo_usd from analise_edital where criado_em >= ${desde.toISOString()}::timestamptz
      union all
      select custo_usd from pergunta_edital where criado_em >= ${desde.toISOString()}::timestamptz
      union all
      select custo_usd from oportunidade where criado_em >= ${desde.toISOString()}::timestamptz
    ) gastos
  `)) as unknown as { total: number }[];
  return linhas[0]?.total ?? 0;
}

/** Começo do dia de hoje no horário de Brasília. */
export function inicioDoDiaBrasilia(agora = new Date()): Date {
  const data = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
  return new Date(`${data}T00:00:00-03:00`);
}
