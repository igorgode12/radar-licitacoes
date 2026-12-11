CREATE TABLE "documento" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"licitacao_id" bigint NOT NULL,
	"sequencial" integer NOT NULL,
	"titulo" text NOT NULL,
	"tipo_id" integer,
	"tipo_nome" text,
	"url" text NOT NULL,
	"publicado_em" timestamp with time zone,
	"ativo" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "execucao_coleta" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tipo" text NOT NULL,
	"iniciada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"finalizada_em" timestamp with time zone,
	"status" text DEFAULT 'em_andamento' NOT NULL,
	"paginas" integer DEFAULT 0 NOT NULL,
	"registros" integer DEFAULT 0 NOT NULL,
	"novos" integer DEFAULT 0 NOT NULL,
	"erro" text
);
--> statement-breakpoint
CREATE TABLE "item_licitacao" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"licitacao_id" bigint NOT NULL,
	"numero_item" integer NOT NULL,
	"descricao" text NOT NULL,
	"quantidade" numeric(18, 4),
	"unidade_medida" text,
	"valor_unitario_estimado" numeric(18, 4),
	"valor_total" numeric(18, 2),
	"material_ou_servico" text,
	"beneficio" text,
	"criterio_julgamento" text
);
--> statement-breakpoint
CREATE TABLE "licitacao" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"numero_controle_pncp" text NOT NULL,
	"orgao_cnpj" text NOT NULL,
	"orgao_nome" text NOT NULL,
	"unidade_nome" text,
	"uf" text,
	"municipio" text,
	"codigo_ibge" text,
	"ano_compra" integer NOT NULL,
	"sequencial_compra" integer NOT NULL,
	"numero_compra" text,
	"modalidade_id" integer NOT NULL,
	"modalidade_nome" text NOT NULL,
	"modo_disputa" text,
	"situacao" text,
	"objeto" text NOT NULL,
	"informacao_complementar" text,
	"valor_estimado" numeric(18, 2),
	"srp" boolean DEFAULT false NOT NULL,
	"data_publicacao" timestamp with time zone,
	"data_abertura_proposta" timestamp with time zone,
	"data_encerramento_proposta" timestamp with time zone,
	"atualizado_no_pncp_em" timestamp with time zone,
	"link_origem" text,
	"dados_brutos" jsonb NOT NULL,
	"coletado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"detalhado_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_licitacao_id_licitacao_id_fk" FOREIGN KEY ("licitacao_id") REFERENCES "public"."licitacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_licitacao" ADD CONSTRAINT "item_licitacao_licitacao_id_licitacao_id_fk" FOREIGN KEY ("licitacao_id") REFERENCES "public"."licitacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "documento_uk" ON "documento" USING btree ("licitacao_id","sequencial");--> statement-breakpoint
CREATE UNIQUE INDEX "item_licitacao_uk" ON "item_licitacao" USING btree ("licitacao_id","numero_item");--> statement-breakpoint
CREATE UNIQUE INDEX "licitacao_numero_controle_pncp_uk" ON "licitacao" USING btree ("numero_controle_pncp");--> statement-breakpoint
CREATE INDEX "licitacao_encerramento_idx" ON "licitacao" USING btree ("data_encerramento_proposta");--> statement-breakpoint
CREATE INDEX "licitacao_uf_idx" ON "licitacao" USING btree ("uf");--> statement-breakpoint
CREATE INDEX "licitacao_modalidade_idx" ON "licitacao" USING btree ("modalidade_id");--> statement-breakpoint
CREATE INDEX "licitacao_valor_idx" ON "licitacao" USING btree ("valor_estimado");--> statement-breakpoint
CREATE INDEX "licitacao_pendente_detalhe_idx" ON "licitacao" USING btree ("id") WHERE "licitacao"."detalhado_em" is null;