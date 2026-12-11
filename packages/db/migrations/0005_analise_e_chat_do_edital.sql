CREATE TABLE "analise_edital" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"licitacao_id" bigint NOT NULL,
	"ficha" jsonb NOT NULL,
	"nota" integer NOT NULL,
	"texto_parcial" boolean DEFAULT false NOT NULL,
	"modelo" text NOT NULL,
	"tokens_entrada" integer NOT NULL,
	"tokens_saida" integer NOT NULL,
	"custo_usd" numeric(10, 6) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analise_edital_licitacaoId_unique" UNIQUE("licitacao_id")
);
--> statement-breakpoint
CREATE TABLE "pergunta_edital" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"licitacao_id" bigint NOT NULL,
	"pergunta" text NOT NULL,
	"resposta" text NOT NULL,
	"encontrou" boolean NOT NULL,
	"citacoes" jsonb NOT NULL,
	"modelo" text NOT NULL,
	"tokens_entrada" integer NOT NULL,
	"tokens_saida" integer NOT NULL,
	"custo_usd" numeric(10, 6) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analise_edital" ADD CONSTRAINT "analise_edital_licitacao_id_licitacao_id_fk" FOREIGN KEY ("licitacao_id") REFERENCES "public"."licitacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pergunta_edital" ADD CONSTRAINT "pergunta_edital_licitacao_id_licitacao_id_fk" FOREIGN KEY ("licitacao_id") REFERENCES "public"."licitacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pergunta_licitacao_idx" ON "pergunta_edital" USING btree ("licitacao_id","criado_em");