import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { MODELO_LLM, type ModeloLinguagem } from '@radar/ai';
import { desc, eq, gastoComIaDesde, inicioDoDiaBrasilia, schema, sql } from '@radar/db';
import {
  FILA_ANALISES,
  idJobAnalise,
  type AnaliseJob,
  type Env,
  type ProgressoAnalise,
} from '@radar/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { EditaisService } from '../editais/editais.service.js';
import { ENV, InfraService } from '../infra/infra.module.js';

const { licitacao, analiseEdital, perguntaEdital } = schema;

export const MODELO = Symbol('MODELO');

/** Trechos enviados ao modelo por pergunta: o bastante para responder, pouco para custar. */
const TRECHOS_POR_PERGUNTA = 6;

export class IaIndisponivel extends Error {
  constructor(
    message: string,
    readonly motivo: 'desligada' | 'limite' | 'sem_edital',
  ) {
    super(message);
  }
}

export interface Citacao {
  documentoId: number;
  documento: string | null;
  pagina: number;
}

@Injectable()
export class AnalisesService implements OnApplicationShutdown {
  private readonly conexaoFila: Redis;
  private readonly fila: Queue<AnaliseJob>;

  constructor(
    private readonly infra: InfraService,
    private readonly editais: EditaisService,
    @Inject(ENV) private readonly env: Env,
    @Inject(MODELO) private readonly modelo: ModeloLinguagem,
  ) {
    this.conexaoFila = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
    this.conexaoFila.on('error', () => undefined);
    this.fila = new Queue<AnaliseJob>(FILA_ANALISES, { connection: this.conexaoFila });
  }

  get iaAtiva(): boolean {
    return Boolean(this.env.ANTHROPIC_API_KEY);
  }

  private async existe(licitacaoId: number) {
    const linhas = await this.infra.db
      .select({ id: licitacao.id })
      .from(licitacao)
      .where(eq(licitacao.id, licitacaoId));
    return linhas.length > 0;
  }

  /** Antes de cada chamada paga: IA ligada e gasto do dia abaixo do teto. */
  private async garantirOrcamento() {
    if (!this.iaAtiva) {
      throw new IaIndisponivel('IA desligada: defina ANTHROPIC_API_KEY no .env.', 'desligada');
    }
    const gasto = await gastoComIaDesde(this.infra.db, inicioDoDiaBrasilia());
    if (gasto >= this.env.IA_LIMITE_DIARIO_USD) {
      throw new IaIndisponivel(
        `Limite diário de gasto com IA atingido (US$ ${this.env.IA_LIMITE_DIARIO_USD.toFixed(2)}). Volta amanhã.`,
        'limite',
      );
    }
  }

  async ficha(licitacaoId: number) {
    if (!(await this.existe(licitacaoId))) return null;
    const [[analise], job] = await Promise.all([
      this.infra.db.select().from(analiseEdital).where(eq(analiseEdital.licitacaoId, licitacaoId)),
      this.fila.getJob(idJobAnalise(licitacaoId)),
    ]);
    const estado = job ? await job.getState() : 'unknown';
    const emAndamento = ['waiting', 'active', 'delayed', 'prioritized'].includes(estado);
    return {
      iaAtiva: this.iaAtiva,
      emAndamento,
      // Etapa atual e desde quando, para a tela mostrar o progresso com cronômetro.
      progresso: emAndamento && job ? progressoDoJob(job.progress, job.timestamp) : null,
      // Uma tentativa que falhou fica registrada para a tela explicar o motivo.
      erro: estado === 'failed' ? (job?.failedReason ?? 'A geração da ficha falhou.') : null,
      analise: analise ?? null,
    };
  }

  /** Fichas prontas mais recentes, para a vitrine da página inicial. */
  async recentes(limite = 6) {
    return this.infra.db
      .select({
        licitacaoId: analiseEdital.licitacaoId,
        nota: analiseEdital.nota,
        resumo: sql<string>`${analiseEdital.ficha}->>'resumo'`,
        criadoEm: analiseEdital.criadoEm,
        objeto: licitacao.objeto,
        orgaoNome: licitacao.orgaoNome,
        municipio: licitacao.municipio,
        uf: licitacao.uf,
        valorEstimado: licitacao.valorEstimado,
      })
      .from(analiseEdital)
      .innerJoin(licitacao, eq(licitacao.id, analiseEdital.licitacaoId))
      .orderBy(desc(analiseEdital.criadoEm))
      .limit(limite);
  }

  async solicitarFicha(licitacaoId: number) {
    if (!(await this.existe(licitacaoId))) return null;
    await this.garantirOrcamento();
    // Um pedido anterior que falhou fica na fila com o mesmo id: remove para pedir de novo.
    const anterior = await this.fila.getJob(idJobAnalise(licitacaoId));
    if (anterior && (await anterior.isFailed())) await anterior.remove();
    await this.fila.add(
      'gerar-ficha',
      { licitacaoId },
      { jobId: idJobAnalise(licitacaoId), removeOnComplete: true, removeOnFail: { age: 3600 } },
    );
    return this.ficha(licitacaoId);
  }

  async perguntas(licitacaoId: number) {
    return this.infra.db
      .select({
        id: perguntaEdital.id,
        pergunta: perguntaEdital.pergunta,
        resposta: perguntaEdital.resposta,
        encontrou: perguntaEdital.encontrou,
        citacoes: perguntaEdital.citacoes,
        custoUsd: perguntaEdital.custoUsd,
        criadoEm: perguntaEdital.criadoEm,
      })
      .from(perguntaEdital)
      .where(eq(perguntaEdital.licitacaoId, licitacaoId))
      .orderBy(desc(perguntaEdital.criadoEm))
      .limit(20);
  }

  /**
   * Chat do edital (RAG): a busca híbrida acha os trechos, o modelo responde
   * só com eles e diz quais usou. As citações apontam para documento e página.
   */
  async perguntar(licitacaoId: number, pergunta: string) {
    if (!(await this.existe(licitacaoId))) return null;
    await this.garantirOrcamento();

    const trechos = await this.editais.buscar(licitacaoId, pergunta, TRECHOS_POR_PERGUNTA);
    if (trechos.length === 0) {
      throw new IaIndisponivel(
        'O edital ainda não foi lido. Clique em "Ler edital com IA".',
        'sem_edital',
      );
    }
    const { resposta, uso } = await this.modelo.responder(pergunta, trechos);

    const vistos = new Set<string>();
    const citacoes: Citacao[] = [];
    for (const numero of resposta.trechosUsados) {
      const t = trechos[numero - 1];
      if (!t) continue; // número inventado pelo modelo: ignora
      const chave = `${t.documentoId}:${t.pagina}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      citacoes.push({ documentoId: t.documentoId, documento: t.documento, pagina: t.pagina });
    }

    const [salva] = await this.infra.db
      .insert(perguntaEdital)
      .values({
        licitacaoId,
        pergunta,
        resposta: resposta.resposta,
        encontrou: resposta.encontrou,
        citacoes: resposta.encontrou ? citacoes : [],
        modelo: MODELO_LLM,
        ...uso,
      })
      .returning();
    return salva!;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.fila.close();
    this.conexaoFila.disconnect();
  }
}

function progressoDoJob(progresso: unknown, criadoEm: number) {
  const dados =
    progresso && typeof progresso === 'object' && 'etapa' in progresso
      ? (progresso as ProgressoAnalise)
      : { etapa: 'na_fila' as const };
  return { ...dados, desde: new Date(criadoEm).toISOString() };
}
