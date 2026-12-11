/**
 * Schema do banco (Drizzle ORM). Ver docs/PLANEJAMENTO.md §8.
 * A extensão pgvector é habilitada pela migração 0000 (custom SQL).
 */
import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  customType,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

/** Tipo tsvector do PostgreSQL (busca por palavras). */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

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
    /**
     * Embedding de objeto + itens (multilingual-e5-small), usado para achar licitações
     * parecidas com o que uma empresa vende. Refeito quando os itens chegam.
     */
    embedding: vector({ dimensions: 384 }),
    indexadoEm: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('licitacao_numero_controle_pncp_uk').on(t.numeroControlePncp),
    index('licitacao_encerramento_idx').on(t.dataEncerramentoProposta),
    index('licitacao_uf_idx').on(t.uf),
    index('licitacao_modalidade_idx').on(t.modalidadeId),
    index('licitacao_valor_idx').on(t.valorEstimado),
    index('licitacao_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index('licitacao_pendente_indexacao_idx')
      .on(t.id)
      .where(sql`${t.indexadoEm} is null`),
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
    /**
     * pendente → na_fila → processado | sem_texto (escaneado) | nao_suportado | falhou.
     * "ignorado" = documento que não é edital (ata, contrato, recurso...).
     */
    status: text().notNull().default('pendente'),
    bytes: integer(),
    paginas: integer(),
    /** SHA-256 do arquivo: o mesmo PDF publicado duas vezes não é processado de novo. */
    hash: text(),
    erro: text(),
    processadoEm: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('documento_uk').on(t.licitacaoId, t.sequencial)],
);

/** Trechos do texto dos editais: a base da busca e do RAG. */
export const trecho = pgTable(
  'trecho',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    documentoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => documento.id, { onDelete: 'cascade' }),
    licitacaoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => licitacao.id, { onDelete: 'cascade' }),
    pagina: integer().notNull(),
    ordem: integer().notNull(),
    texto: text().notNull(),
    /**
     * Índice de palavras em português, com radicais ("atestados" acha "atestado")
     * e sem acentos ("tecnico" acha "técnico"). f_unaccent é criada na migração 0004.
     */
    tsv: tsvector().generatedAlwaysAs(sql`to_tsvector('portuguese', f_unaccent(texto))`),
    /** Embedding do modelo multilingual-e5-small (384 dimensões). */
    embedding: vector({ dimensions: 384 }),
  },
  (t) => [
    uniqueIndex('trecho_uk').on(t.documentoId, t.ordem),
    index('trecho_licitacao_idx').on(t.licitacaoId),
    index('trecho_tsv_idx').using('gin', t.tsv),
    index('trecho_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);

/**
 * Empresa que quer vender para o governo. Sem senha (projeto de demonstração):
 * quem tem a `chave` (guardada num cookie) acessa o perfil.
 */
export const empresa = pgTable('empresa', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  chave: text().notNull().unique(),
  nome: text().notNull(),
  /** O que a empresa vende ou faz, em texto livre. É a base do match. */
  descricao: text().notNull(),
  /** Estados atendidos; vazio = Brasil todo. */
  ufs: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  valorMinimo: numeric({ precision: 18, scale: 2, mode: 'number' }),
  valorMaximo: numeric({ precision: 18, scale: 2, mode: 'number' }),
  /** Micro ou pequena empresa: tem preferência em muitas licitações. */
  mePequena: boolean().notNull().default(true),
  /** Grupos de documentos que a empresa já tem (mesmas categorias da ficha do edital). */
  documentos: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  embedding: vector({ dimensions: 384 }),
  criadoEm: agora(),
  atualizadoEm: agora(),
  /** Até quando as licitações já foram comparadas com este perfil. */
  comparadoAte: timestamp({ withTimezone: true }),
});

/** Licitação comparada com uma empresa: o veredito da IA e se o aviso já foi visto. */
export const oportunidade = pgTable(
  'oportunidade',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    empresaId: bigint({ mode: 'number' })
      .notNull()
      .references(() => empresa.id, { onDelete: 'cascade' }),
    licitacaoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => licitacao.id, { onDelete: 'cascade' }),
    /** Parecença por significado (0 a 1) do filtro gratuito. */
    similaridade: real().notNull(),
    /** combina | talvez | nao_combina */
    veredito: text().notNull(),
    motivo: text().notNull(),
    /** Números dos itens que a empresa poderia fornecer. */
    itens: integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    modelo: text().notNull(),
    tokensEntrada: integer().notNull(),
    tokensSaida: integer().notNull(),
    custoUsd: numeric({ precision: 10, scale: 6, mode: 'number' }).notNull(),
    criadoEm: agora(),
    /** null = aviso ainda não visto (conta no sino). */
    vistaEm: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('oportunidade_uk').on(t.empresaId, t.licitacaoId),
    index('oportunidade_empresa_idx').on(t.empresaId, t.criadoEm),
  ],
);

/** Ficha do edital gerada pela IA: uma por licitação, reaproveitada por todos. */
export const analiseEdital = pgTable('analise_edital', {
  id: bigserial({ mode: 'number' }).primaryKey(),
  licitacaoId: bigint({ mode: 'number' })
    .notNull()
    .unique()
    .references(() => licitacao.id, { onDelete: 'cascade' }),
  /** Ficha validada pelo esquema (ver @radar/ai fichaSchema). */
  ficha: jsonb().notNull(),
  nota: integer().notNull(),
  /** true quando o edital era grande demais e só o começo foi lido. */
  textoParcial: boolean().notNull().default(false),
  modelo: text().notNull(),
  tokensEntrada: integer().notNull(),
  tokensSaida: integer().notNull(),
  custoUsd: numeric({ precision: 10, scale: 6, mode: 'number' }).notNull(),
  criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Perguntas feitas ao edital (chat), com a resposta, as páginas citadas e o custo. */
export const perguntaEdital = pgTable(
  'pergunta_edital',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    licitacaoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => licitacao.id, { onDelete: 'cascade' }),
    pergunta: text().notNull(),
    resposta: text().notNull(),
    encontrou: boolean().notNull(),
    /** [{ documentoId, documento, pagina }] dos trechos que sustentam a resposta. */
    citacoes: jsonb().notNull(),
    modelo: text().notNull(),
    tokensEntrada: integer().notNull(),
    tokensSaida: integer().notNull(),
    custoUsd: numeric({ precision: 10, scale: 6, mode: 'number' }).notNull(),
    criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('pergunta_licitacao_idx').on(t.licitacaoId, t.criadoEm)],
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

export const documentoRelations = relations(documento, ({ one, many }) => ({
  licitacao: one(licitacao, { fields: [documento.licitacaoId], references: [licitacao.id] }),
  trechos: many(trecho),
}));

export const trechoRelations = relations(trecho, ({ one }) => ({
  documento: one(documento, { fields: [trecho.documentoId], references: [documento.id] }),
}));

export type Licitacao = typeof licitacao.$inferSelect;
export type NovaLicitacao = typeof licitacao.$inferInsert;
export type ItemLicitacao = typeof itemLicitacao.$inferSelect;
export type NovoItemLicitacao = typeof itemLicitacao.$inferInsert;
export type Documento = typeof documento.$inferSelect;
export type NovoDocumento = typeof documento.$inferInsert;
export type AnaliseEdital = typeof analiseEdital.$inferSelect;
export type Empresa = typeof empresa.$inferSelect;
export type Oportunidade = typeof oportunidade.$inferSelect;
export type PerguntaEdital = typeof perguntaEdital.$inferSelect;
export type Trecho = typeof trecho.$inferSelect;
export type NovoTrecho = typeof trecho.$inferInsert;
export type ExecucaoColeta = typeof execucaoColeta.$inferSelect;
