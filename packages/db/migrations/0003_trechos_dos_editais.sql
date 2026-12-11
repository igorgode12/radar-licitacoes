CREATE TABLE "trecho" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"documento_id" bigint NOT NULL,
	"licitacao_id" bigint NOT NULL,
	"pagina" integer NOT NULL,
	"ordem" integer NOT NULL,
	"texto" text NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('portuguese', texto)) STORED,
	"embedding" vector(384)
);
--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN "bytes" integer;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN "paginas" integer;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN "hash" text;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN "erro" text;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN "processado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trecho" ADD CONSTRAINT "trecho_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trecho" ADD CONSTRAINT "trecho_licitacao_id_licitacao_id_fk" FOREIGN KEY ("licitacao_id") REFERENCES "public"."licitacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "trecho_uk" ON "trecho" USING btree ("documento_id","ordem");--> statement-breakpoint
CREATE INDEX "trecho_licitacao_idx" ON "trecho" USING btree ("licitacao_id");--> statement-breakpoint
CREATE INDEX "trecho_tsv_idx" ON "trecho" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "trecho_embedding_idx" ON "trecho" USING hnsw ("embedding" vector_cosine_ops);