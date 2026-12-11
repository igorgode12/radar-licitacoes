import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { and, count, desc, eq, isNull, ne, schema, sql } from '@radar/db';
import { FILA_MATCH, idJobMatchEmpresa, type Env, type MatchJob } from '@radar/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { z } from 'zod';
import { ENV, InfraService } from '../infra/infra.module.js';

const { empresa, oportunidade, licitacao, analiseEdital } = schema;

export const UFS = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
] as const;

export const CATEGORIAS_DOCUMENTO = [
  'habilitacao_juridica',
  'regularidade_fiscal',
  'qualificacao_tecnica',
  'qualificacao_economica',
] as const;

export const perfilSchema = z
  .object({
    nome: z.string().trim().min(2, 'Informe o nome da empresa').max(120),
    descricao: z
      .string()
      .trim()
      .min(20, 'Descreva em pelo menos uma frase o que a empresa vende ou faz')
      .max(2000),
    ufs: z.array(z.enum(UFS)).max(27).default([]),
    valorMinimo: z.number().nonnegative().nullable().default(null),
    valorMaximo: z.number().positive().nullable().default(null),
    mePequena: z.boolean().default(true),
    documentos: z.array(z.enum(CATEGORIAS_DOCUMENTO)).default([]),
  })
  .refine((p) => p.valorMinimo == null || p.valorMaximo == null || p.valorMinimo <= p.valorMaximo, {
    message: 'O valor mínimo é maior que o máximo',
    path: ['valorMinimo'],
  });

export type Perfil = z.infer<typeof perfilSchema>;

/**
 * Empresas e suas oportunidades. Sem senha (projeto de demonstração): a `chave`
 * aleatória, guardada num cookie do navegador, identifica a empresa.
 */
@Injectable()
export class EmpresasService implements OnApplicationShutdown {
  private readonly conexaoFila: Redis;
  private readonly fila: Queue<MatchJob>;

  constructor(
    private readonly infra: InfraService,
    @Inject(ENV) env: Env,
  ) {
    this.conexaoFila = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
    this.conexaoFila.on('error', () => undefined);
    this.fila = new Queue<MatchJob>(FILA_MATCH, { connection: this.conexaoFila });
  }

  private get db() {
    return this.infra.db;
  }

  async criar(perfil: Perfil) {
    const [nova] = await this.db
      .insert(empresa)
      .values({ ...perfil, chave: randomUUID() })
      .returning({ id: empresa.id, chave: empresa.chave });
    await this.procurar(nova!.id);
    return nova!;
  }

  async atualizar(chave: string, perfil: Perfil) {
    const [alterada] = await this.db
      .update(empresa)
      .set({ ...perfil, atualizadoEm: new Date() })
      .where(eq(empresa.chave, chave))
      .returning({ id: empresa.id });
    if (!alterada) return null;
    await this.procurar(alterada.id);
    return this.obter(chave);
  }

  /** Pede ao worker para comparar o perfil com as licitações abertas. */
  private async procurar(empresaId: number) {
    const anterior = await this.fila.getJob(idJobMatchEmpresa(empresaId));
    if (anterior && ((await anterior.isFailed()) || (await anterior.isCompleted()))) {
      await anterior.remove();
    }
    await this.fila.add(
      'empresa',
      { tipo: 'empresa', empresaId },
      { jobId: idJobMatchEmpresa(empresaId), removeOnComplete: true, removeOnFail: { age: 3600 } },
    );
  }

  async obter(chave: string) {
    const [e] = await this.db
      .select({
        id: empresa.id,
        nome: empresa.nome,
        descricao: empresa.descricao,
        ufs: empresa.ufs,
        valorMinimo: empresa.valorMinimo,
        valorMaximo: empresa.valorMaximo,
        mePequena: empresa.mePequena,
        documentos: empresa.documentos,
        criadoEm: empresa.criadoEm,
        comparadoAte: empresa.comparadoAte,
      })
      .from(empresa)
      .where(eq(empresa.chave, chave));
    if (!e) return null;

    const [[{ novas } = { novas: 0 }], [{ total } = { total: 0 }], job, porVeredito, [abertas]] =
      await Promise.all([
        this.db
          .select({ novas: count() })
          .from(oportunidade)
          .where(and(eq(oportunidade.empresaId, e.id), isNull(oportunidade.vistaEm))),
        this.db
          .select({ total: count() })
          .from(oportunidade)
          .where(and(eq(oportunidade.empresaId, e.id), ne(oportunidade.veredito, 'nao_combina'))),
        this.fila.getJob(idJobMatchEmpresa(e.id)),
        this.db
          .select({ veredito: oportunidade.veredito, n: count() })
          .from(oportunidade)
          .where(eq(oportunidade.empresaId, e.id))
          .groupBy(oportunidade.veredito),
        this.db
          .select({ n: count() })
          .from(licitacao)
          .where(sql`${licitacao.dataEncerramentoProposta} > now()`),
      ]);
    const vereditos = Object.fromEntries(porVeredito.map((v) => [v.veredito, v.n]));
    const estado = job ? await job.getState() : 'unknown';
    return {
      ...e,
      oportunidadesNovas: novas,
      oportunidades: total,
      procurando: ['waiting', 'active', 'delayed', 'prioritized'].includes(estado),
      /** O caminho do match: todas as abertas → parecidas (filtro grátis) → aprovadas pela IA. */
      funil: {
        abertas: abertas?.n ?? 0,
        analisadas: porVeredito.reduce((soma, v) => soma + v.n, 0),
        combinam: vereditos.combina ?? 0,
        talvez: vereditos.talvez ?? 0,
      },
      erroBusca: estado === 'failed' ? (job?.failedReason ?? 'A busca falhou.') : null,
    };
  }

  /** Licitações que combinam (ou talvez) com a empresa, das melhores para as piores. */
  async oportunidades(chave: string) {
    const [e] = await this.db
      .select({ id: empresa.id })
      .from(empresa)
      .where(eq(empresa.chave, chave));
    if (!e) return null;
    return this.db
      .select({
        id: oportunidade.id,
        licitacaoId: oportunidade.licitacaoId,
        veredito: oportunidade.veredito,
        motivo: oportunidade.motivo,
        itens: oportunidade.itens,
        similaridade: oportunidade.similaridade,
        // "nova" = encontrada nas últimas 24 h (o sino conta as ainda não vistas).
        nova: sql<boolean>`${oportunidade.criadoEm} > now() - interval '24 hours'`,
        criadoEm: oportunidade.criadoEm,
        objeto: licitacao.objeto,
        orgaoNome: licitacao.orgaoNome,
        municipio: licitacao.municipio,
        uf: licitacao.uf,
        valorEstimado: licitacao.valorEstimado,
        encerramento: licitacao.dataEncerramentoProposta,
        nota: analiseEdital.nota,
      })
      .from(oportunidade)
      .innerJoin(licitacao, eq(licitacao.id, oportunidade.licitacaoId))
      .leftJoin(analiseEdital, eq(analiseEdital.licitacaoId, oportunidade.licitacaoId))
      .where(and(eq(oportunidade.empresaId, e.id), ne(oportunidade.veredito, 'nao_combina')))
      .orderBy(
        sql`case ${oportunidade.veredito} when 'combina' then 0 else 1 end`,
        desc(oportunidade.similaridade),
      )
      .limit(100);
  }

  /** Zera o contador do sino. */
  async marcarVistas(chave: string) {
    const [e] = await this.db
      .select({ id: empresa.id })
      .from(empresa)
      .where(eq(empresa.chave, chave));
    if (!e) return null;
    await this.db
      .update(oportunidade)
      .set({ vistaEm: new Date() })
      .where(and(eq(oportunidade.empresaId, e.id), isNull(oportunidade.vistaEm)));
    return { ok: true };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.fila.close();
    this.conexaoFila.disconnect();
  }
}
