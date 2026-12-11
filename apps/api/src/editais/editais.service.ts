import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { fundirRankings, type GeradorEmbeddings } from '@radar/ai';
import { and, asc, cosineDistance, count, eq, schema, sql } from '@radar/db';
import { FILA_EDITAIS, idJobEdital, type EditalJob, type Env } from '@radar/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { ENV, InfraService } from '../infra/infra.module.js';

const { licitacao, documento, trecho } = schema;

export const EMBEDDINGS = Symbol('EMBEDDINGS');

/** Quantos candidatos cada método de busca traz antes da fusão. */
const CANDIDATOS = 20;

export interface ResultadoBusca {
  trechoId: number;
  documentoId: number;
  documento: string | null;
  pagina: number;
  texto: string;
  pontuacao: number;
  /** Quais métodos encontraram o trecho: palavras, significado ou ambos. */
  encontradoPor: ('palavras' | 'significado')[];
}

@Injectable()
export class EditaisService implements OnApplicationShutdown {
  private readonly conexaoFila: Redis;
  private readonly fila: Queue<EditalJob>;

  constructor(
    private readonly infra: InfraService,
    @Inject(ENV) private readonly env: Env,
    @Inject(EMBEDDINGS) private readonly embeddings: GeradorEmbeddings,
  ) {
    // BullMQ exige maxRetriesPerRequest: null na conexão.
    this.conexaoFila = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
    this.conexaoFila.on('error', () => undefined);
    this.fila = new Queue<EditalJob>(FILA_EDITAIS, { connection: this.conexaoFila });
  }

  private existe(licitacaoId: number) {
    return this.infra.db
      .select({ id: licitacao.id })
      .from(licitacao)
      .where(eq(licitacao.id, licitacaoId))
      .then((linhas) => linhas.length > 0);
  }

  /** Situação da leitura: cada documento, quantos trechos e se há leitura em andamento. */
  async situacao(licitacaoId: number) {
    if (!(await this.existe(licitacaoId))) return null;
    const db = this.infra.db;
    const [documentos, [totais], estadoJob] = await Promise.all([
      db
        .select({
          id: documento.id,
          titulo: documento.titulo,
          tipoNome: documento.tipoNome,
          url: documento.url,
          status: documento.status,
          paginas: documento.paginas,
          erro: documento.erro,
          processadoEm: documento.processadoEm,
        })
        .from(documento)
        .where(and(eq(documento.licitacaoId, licitacaoId), eq(documento.ativo, true)))
        .orderBy(asc(documento.sequencial)),
      db.select({ trechos: count() }).from(trecho).where(eq(trecho.licitacaoId, licitacaoId)),
      this.fila.getJobState(idJobEdital(licitacaoId)),
    ]);
    const emAndamento = ['waiting', 'active', 'delayed', 'prioritized'].includes(estadoJob);
    return { licitacaoId, emAndamento, trechos: totais?.trechos ?? 0, documentos };
  }

  /** Pede ao worker para ler o edital. Pedir de novo enquanto está na fila não duplica. */
  async solicitarLeitura(licitacaoId: number) {
    if (!(await this.existe(licitacaoId))) return null;
    await this.fila.add(
      'ler-edital',
      { licitacaoId },
      { jobId: idJobEdital(licitacaoId), removeOnComplete: true, removeOnFail: true },
    );
    return this.situacao(licitacaoId);
  }

  /**
   * Busca híbrida no edital: por palavras (full-text em português, com radicais)
   * e por significado (embeddings), combinadas com Reciprocal Rank Fusion.
   */
  async buscar(licitacaoId: number, pergunta: string, limite = 6): Promise<ResultadoBusca[]> {
    const db = this.infra.db;
    const campos = {
      id: trecho.id,
      documentoId: trecho.documentoId,
      documento: documento.titulo,
      pagina: trecho.pagina,
      texto: trecho.texto,
    };
    // Mesma normalização do índice (f_unaccent): "tecnico" acha "técnico".
    const consulta = sql`websearch_to_tsquery('portuguese', f_unaccent(${pergunta}))`;

    const [porPalavras, vetor] = await Promise.all([
      db
        .select(campos)
        .from(trecho)
        .innerJoin(documento, eq(documento.id, trecho.documentoId))
        .where(and(eq(trecho.licitacaoId, licitacaoId), sql`${trecho.tsv} @@ ${consulta}`))
        .orderBy(sql`ts_rank_cd(${trecho.tsv}, ${consulta}) desc`)
        .limit(CANDIDATOS),
      this.embeddings.consulta(pergunta),
    ]);
    const porSignificado = await db
      .select(campos)
      .from(trecho)
      .innerJoin(documento, eq(documento.id, trecho.documentoId))
      .where(eq(trecho.licitacaoId, licitacaoId))
      .orderBy(cosineDistance(trecho.embedding, vetor))
      .limit(CANDIDATOS);

    const idsPalavras = new Set(porPalavras.map((t) => t.id));
    const idsSignificado = new Set(porSignificado.map((t) => t.id));
    return fundirRankings([porPalavras, porSignificado], { limite }).map((t) => ({
      trechoId: t.id,
      documentoId: t.documentoId,
      documento: t.documento,
      pagina: t.pagina,
      texto: t.texto,
      pontuacao: Number(t.pontuacao.toFixed(5)),
      encontradoPor: [
        ...(idsPalavras.has(t.id) ? (['palavras'] as const) : []),
        ...(idsSignificado.has(t.id) ? (['significado'] as const) : []),
      ],
    }));
  }

  /** Caminho do PDF guardado pelo worker, se o documento já foi lido. */
  async caminhoDoPdf(documentoId: number) {
    const [doc] = await this.infra.db
      .select({ hash: documento.hash, titulo: documento.titulo })
      .from(documento)
      .where(eq(documento.id, documentoId));
    if (!doc?.hash) return null;
    const caminho = join(this.env.ARQUIVOS_DIR, `${doc.hash}.pdf`);
    return existsSync(caminho) ? { caminho, titulo: doc.titulo } : null;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.fila.close();
    this.conexaoFila.disconnect();
  }
}
