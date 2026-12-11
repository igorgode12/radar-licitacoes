/**
 * Schema do banco (Drizzle ORM). Ver docs/PLANEJAMENTO.md §8.
 * A extensão pgvector é habilitada pela migração 0000 (custom SQL).
 */
import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const agora = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** Uma licitação (o PNCP chama de "contratação"). */
export const licitacao = pgTable(
  'licitacao',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    numeroControlePncp: text().notNull(),
    orgaoCnpj: text().notNull(),
    orgaoNome: text().notNull(),
    unidadeNome: text(),
    uf: text(),
    municipio: text(),
    codigoIbge: text(),
    anoCompra: integer().notNull(),
    sequencialCompra: integer().notNull(),
    numeroCompra: text(),
    modalidadeId: integer().notNull(),
    modalidadeNome: text().notNull(),
    modoDisputa: text(),
    situacao: text(),
    objeto: text().notNull(),
    informacaoComplementar: text(),
    /** Valor estimado em reais. numeric evita erro de arredondamento. */
    valorEstimado: numeric({ precision: 18, scale: 2, mode: 'number' }),
    srp: boolean().notNull().default(false),
    dataPublicacao: timestamp({ withTimezone: true }),
    dataAberturaProposta: timestamp({ withTimezone: true }),
    dataEncerramentoProposta: timestamp({ withTimezone: true }),
    atualizadoNoPncpEm: timestamp({ withTimezone: true }),
    linkOrigem: text(),
    /** Resposta original do PNCP, para reprocessar sem nova coleta. */
    dadosBrutos: jsonb().notNull(),
    coletadoEm: agora(),
    /** Quando itens e documentos foram buscados pela última vez. */
    detalhadoEm: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('licitacao_numero_controle_pncp_uk').on(t.numeroControlePncp),
    index('licitacao_encerramento_idx').on(t.dataEncerramentoProposta),
    index('licitacao_uf_idx').on(t.uf),
    index('licitacao_modalidade_idx').on(t.modalidadeId),
    index('licitacao_valor_idx').on(t.valorEstimado),
    index('licitacao_pendente_detalhe_idx')
      .on(t.id)
      .where(sql`${t.detalhadoEm} is null`),
  ],
);

/** Itens da compra (o que exatamente está sendo comprado). */
export const itemLicitacao = pgTable(
  'item_licitacao',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    licitacaoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => licitacao.id, { onDelete: 'cascade' }),
    numeroItem: integer().notNull(),
    descricao: text().notNull(),
    quantidade: numeric({ precision: 18, scale: 4, mode: 'number' }),
    unidadeMedida: text(),
    valorUnitarioEstimado: numeric({ precision: 18, scale: 4, mode: 'number' }),
    valorTotal: numeric({ precision: 18, scale: 2, mode: 'number' }),
    materialOuServico: text(),
    /** Benefício para micro e pequenas empresas (ex.: "Participação exclusiva para ME/EPP"). */
    beneficio: text(),
    criterioJulgamento: text(),
  },
  (t) => [uniqueIndex('item_licitacao_uk').on(t.licitacaoId, t.numeroItem)],
);

/** Documentos publicados (edital, anexos...). O conteúdo é processado na fase 2. */
export const documento = pgTable(
  'documento',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    licitacaoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => licitacao.id, { onDelete: 'cascade' }),
    sequencial: integer().notNull(),
    titulo: text().notNull(),
    tipoId: integer(),
    tipoNome: text(),
    url: text().notNull(),
    publicadoEm: timestamp({ withTimezone: true }),
    ativo: boolean().notNull().default(true),
    /** pendente → processado | falhou | nao_suportado (fase 2). */
    status: text().notNull().default('pendente'),
  },
  (t) => [uniqueIndex('documento_uk').on(t.licitacaoId, t.sequencial)],
);

/** Registro de cada execução de coleta (alimenta o painel público e ajuda a depurar). */
export const execucaoColeta = pgTable('execucao_coleta', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  tipo: text().notNull(),
  iniciadaEm: agora(),
  finalizadaEm: timestamp({ withTimezone: true }),
  /** em_andamento | concluida | falhou */
  status: text().notNull().default('em_andamento'),
  paginas: integer().notNull().default(0),
  registros: integer().notNull().default(0),
  novos: integer().notNull().default(0),
  erro: text(),
});

export const licitacaoRelations = relations(licitacao, ({ many }) => ({
  itens: many(itemLicitacao),
  documentos: many(documento),
}));

export const itemLicitacaoRelations = relations(itemLicitacao, ({ one }) => ({
  licitacao: one(licitacao, { fields: [itemLicitacao.licitacaoId], references: [licitacao.id] }),
}));

export const documentoRelations = relations(documento, ({ one }) => ({
  licitacao: one(licitacao, { fields: [documento.licitacaoId], references: [licitacao.id] }),
}));

export type Licitacao = typeof licitacao.$inferSelect;
export type NovaLicitacao = typeof licitacao.$inferInsert;
export type ItemLicitacao = typeof itemLicitacao.$inferSelect;
export type NovoItemLicitacao = typeof itemLicitacao.$inferInsert;
export type Documento = typeof documento.$inferSelect;
export type NovoDocumento = typeof documento.$inferInsert;
export type ExecucaoColeta = typeof execucaoColeta.$inferSelect;
