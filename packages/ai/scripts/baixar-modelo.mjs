/**
 * Baixa o modelo de embeddings para MODELOS_DIR (uma vez só) e confere que funciona.
 * Uso: pnpm modelo:baixar (na raiz). Usa o pacote já compilado (dist).
 */
import { loadEnv } from '@radar/shared';
import {
  carregarModelo,
  configurarModelos,
  embeddingsLocais,
  MODELO_EMBEDDING,
} from '../dist/index.js';

const { MODELOS_DIR } = loadEnv();
configurarModelos(MODELOS_DIR);
console.log(`Baixando ${MODELO_EMBEDDING} para ${MODELOS_DIR} (só na primeira vez)...`);
const inicio = Date.now();
await carregarModelo();
const [vetor] = await embeddingsLocais.passagens(['Edital de pregão eletrônico']);
const segundos = Math.round((Date.now() - inicio) / 1000);
console.log(`Pronto em ${segundos} s: vetor com ${vetor.length} dimensões.`);
