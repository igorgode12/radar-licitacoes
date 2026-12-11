CREATE TABLE "empresa" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"chave" text NOT NULL,
	"nome" text NOT NULL,
	"descricao" text NOT NULL,
	"ufs" text[] DEFAULT '{}'::text[] NOT NULL,
	"valor_minimo" numeric(18, 2),
	"valor_maximo" numeric(18, 2),
	"me_pequena" boolean DEFAULT true NOT NULL,
	"documentos" text[] DEFAULT '{}'::text[] NOT NULL,
	"embedding" vector(384),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"comparado_ate" timestamp with time zone,
	CONSTRAINT "empresa_chave_unique" UNIQUE("chave")
);
--> statement-breakpoint
CREATE TABLE "oportunidade" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"empresa_id" bigint NOT NULL,
	"licitacao_id" bigint NOT NULL,
	"similaridade" real NOT NULL,
	"veredito" text NOT NULL,
	"motivo" text NOT NULL,
	"itens" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"modelo" text NOT NULL,
	"tokens_entrada" integer NOT NULL,
	"tokens_saida" integer NOT NULL,
	"custo_usd" numeric(10, 6) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"vista_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "licitacao" ADD COLUMN "embedding" vector(384);--> statement-breakpoint
ALTER TABLE "licitacao" ADD COLUMN "indexado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "oportunidade" ADD CONSTRAINT "oportunidade_empresa_id_empresa_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresa"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oportunidade" ADD CONSTRAINT "oportunidade_licitacao_id_licitacao_id_fk" FOREIGN KEY ("licitacao_id") REFERENCES "public"."licitacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "oportunidade_uk" ON "oportunidade" USING btree ("empresa_id","licitacao_id");--> statement-breakpoint
CREATE INDEX "oportunidade_empresa_idx" ON "oportunidade" USING btree ("empresa_id","criado_em");--> statement-breakpoint
CREATE INDEX "licitacao_embedding_idx" ON "licitacao" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "licitacao_pendente_indexacao_idx" ON "licitacao" USING btree ("id") WHERE "licitacao"."indexado_em" is null;