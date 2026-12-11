/**
 * Embeddings locais e gratuitos com transformers.js (roda no próprio Node, sem API paga).
 *
 * Modelo: multilingual-e5-small (384 dimensões, bom em português, ~120 MB).
 * Na primeira execução o modelo é baixado do Hugging Face e fica guardado na pasta
 * MODELOS_DIR (padrão: data/modelos). Para baixar antes: `pnpm modelo:baixar`.
 * Os modelos E5 pedem prefixos: "passage: " para o texto indexado e "query: " para a pergunta.
 */
import type { FeatureExtractionPipeline } from '@huggingface/transformers';

export const MODELO_EMBEDDING = 'Xenova/multilingual-e5-small';
export const DIMENSOES_EMBEDDING = 384;

export interface GeradorEmbeddings {
  /** Vetores normalizados (comprimento 1), prontos para similaridade de cosseno. */
  passagens(textos: string[]): Promise<number[][]>;
  consulta(texto: string): Promise<number[]>;
}

let pipelinePromessa: Promise<FeatureExtractionPipeline> | undefined;
let pastaModelos: string | undefined;

/** Define onde o modelo fica guardado. Chame antes do primeiro uso. */
export function configurarModelos(pasta: string): void {
  pastaModelos = pasta;
}

/** Carrega o modelo (baixando na primeira vez). Uma única instância por processo. */
export function carregarModelo(): Promise<FeatureExtractionPipeline> {
  pipelinePromessa ??= import('@huggingface/transformers').then(({ env, pipeline }) => {
    if (pastaModelos) env.cacheDir = pastaModelos;
    return pipeline('feature-extraction', MODELO_EMBEDDING, {
      dtype: 'q8',
    }) as Promise<FeatureExtractionPipeline>;
  });
  // Se falhar (ex.: sem internet no primeiro download), a próxima chamada tenta de novo.
  pipelinePromessa.catch(() => {
    pipelinePromessa = undefined;
  });
  return pipelinePromessa;
}

async function vetorizar(textos: string[], loteMaximo = 16): Promise<number[][]> {
  const modelo = await carregarModelo();
  const resultado: number[][] = [];
  for (let i = 0; i < textos.length; i += loteMaximo) {
    const lote = textos.slice(i, i + loteMaximo);
    const tensor = await modelo(lote, { pooling: 'mean', normalize: true });
    resultado.push(...(tensor.tolist() as number[][]));
  }
  return resultado;
}

/** Gerador padrão: modelo local, carregado sob demanda e compartilhado pelo processo. */
export const embeddingsLocais: GeradorEmbeddings = {
  passagens: (textos) => vetorizar(textos.map((t) => `passage: ${t}`)),
  consulta: async (texto) => (await vetorizar([`query: ${texto}`]))[0]!,
};
