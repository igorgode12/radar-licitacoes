-- Busca no edital sem diferenciar acentos ("tecnico" acha "técnico").
-- unaccent() não pode ser usada numa coluna gerada porque não é IMMUTABLE;
-- esta função fixa o dicionário e pode.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN public.unaccent('public.unaccent'::regdictionary, $1);
--> statement-breakpoint
DROP INDEX IF EXISTS "trecho_tsv_idx";
--> statement-breakpoint
ALTER TABLE "trecho" DROP COLUMN "tsv";
--> statement-breakpoint
ALTER TABLE "trecho" ADD COLUMN "tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('portuguese', f_unaccent(texto))) STORED;
--> statement-breakpoint
CREATE INDEX "trecho_tsv_idx" ON "trecho" USING gin ("tsv");
