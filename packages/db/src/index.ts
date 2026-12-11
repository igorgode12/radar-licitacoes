export * from './client.js';
export * from './custos.js';
export * as schema from './schema.js';
export type * from './schema.js';
/** Operadores do Drizzle reexportados, para os apps usarem a mesma instância. */
export {
  and,
  cosineDistance,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';
