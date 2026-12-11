import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  MODELO_LLM,
  textoDaLicitacao,
  type GeradorEmbeddings,
  type LicitacaoParaTriagem,
  type ModeloLinguagem,
} from '@radar/ai';
import {
  and,
  asc,
  cosineDistance,
  eq,
  gastoComIaDesde,
  gt,
  inArray,
  inicioDoDiaBrasilia,
  isNull,
  or,
  schema,
  sql,
  type Database,
} from '@radar/db';
import { LimiteDiarioAtingido } from '../analises/analises.service.js';
import { DB, EMBEDDINGS, LIMITE_DIARIO_USD, MODELO } from '../infra.js';

const { empresa, itemLicitacao, licitacao, oportunidade } = schema;

/** Licitações por chamada de triagem: o prompt do sistema e o perfil são pagos uma vez só. */
const POR_TRIAGEM = 10;
/** Quantas candidatas vão para a IA: na primeira comparação e nas rodadas seguintes. */
const CANDIDATAS_INICIAL = 30;
const CANDIDATAS_RODADA = 10;
/**
 * Parecença mínima (cosseno). O e5 dá notas comprimidas: quase todas as licitações ficam
 * acima de 0,80 para qualquer perfil, e as realmente parecidas entre 0,87 e 0,92
 * (calibrado com perfis de informática e de limpeza). Por isso o filtro vale pela ORDEM;
 * o piso só corta o que é claramente de outro ramo. Nas rodadas, o piso é maior porque
 * as candidatas são só as novas, e não as melhores de todas.
 */
export const SIMILARIDADE_MINIMA = 0.86;
export const SIMILARIDADE_MINIMA_RODADA = 0.88;

/**
 * Match entre empresas e licitações. O filtro por significado é gratuito (modelo local);
 * só as licitações mais parecidas com o perfil vão para a triagem pelo LLM.
 */
@Injectable()
export class MatchService {
  private readonly logger = new Logger(MatchService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(EMBEDDINGS) private readonly embeddings: GeradorEmbeddings,
    @Inject(MODELO) private readonly modelo: ModeloLinguagem,
    @Inject(LIMITE_DIARIO_USD) private readonly limiteDiarioUsd: number,
  ) {}

  /** Gera o embedding das licitações abertas que ainda não têm (ou cujos itens mudaram). */
  async indexarPendentes(lote = 256): Promise<number> {
    let total = 0;
    for (;;) {
      const pendentes = await this.db
        .select({ id: licitacao.id, objeto: licitacao.objeto })
        .from(licitacao)
        .where(
          and(
            isNull(licitacao.indexadoEm),
            or(
              isNull(licitacao.dataEncerramentoProposta),
              gt(licitacao.dataEncerramentoProposta, sql`now()`),
            ),
          ),
        )
        .limit(lote);
      if (pendentes.length === 0) break;

      const itens = await this.itensDe(pendentes.map((p) => p.id));
      const vetores = await this.embeddings.passagens(
        pendentes.map((p) => textoDaLicitacao(p.objeto, itens.get(p.id) ?? [])),
      );
      const agora = new Date();
      await this.db.transaction(async (tx) => {
        for (const [i, p] of pendentes.entries()) {
          await tx
            .update(licitacao)
            .set({ embedding: vetores[i]!, indexadoEm: agora })
            .where(eq(licitacao.id, p.id));
        }
      });
      total += pendentes.length;
    }
    if (total > 0) this.logger.log(`${total} licitações indexadas por significado`);
    return total;
  }

  /**
   * Compara o perfil da empresa com as licitações abertas. Na primeira vez (ou se o
   * perfil mudou) olha todas; depois, só as indexadas desde a última comparação.
   */
  async compararEmpresa(empresaId: number) {
    const inicio = new Date();
    const [e] = await this.db.select().from(empresa).where(eq(empresa.id, empresaId));
    if (!e) return null;

    const perfilMudou = !e.embedding || !e.comparadoAte || e.atualizadoEm > e.comparadoAte;
    let vetor = e.embedding;
    if (perfilMudou) {
      vetor = await this.embeddings.consulta(e.descricao);
      await this.db.update(empresa).set({ embedding: vetor }).where(eq(empresa.id, empresaId));
    }

    const distancia = cosineDistance(licitacao.embedding, vetor!);
    const candidatas = await this.db
      .select({
        id: licitacao.id,
        objeto: licitacao.objeto,
        orgao: licitacao.orgaoNome,
        municipio: licitacao.municipio,
        uf: licitacao.uf,
        valorEstimado: licitacao.valorEstimado,
        similaridade: sql<number>`1 - (${distancia})`,
      })
      .from(licitacao)
      .where(
        and(
          sql`${licitacao.embedding} is not null`,
          sql`${licitacao.dataEncerramentoProposta} > now() + interval '1 day'`,
          e.ufs.length > 0 ? inArray(licitacao.uf, e.ufs) : undefined,
          e.valorMinimo != null
            ? or(
                isNull(licitacao.valorEstimado),
                sql`${licitacao.valorEstimado} >= ${e.valorMinimo}`,
              )
            : undefined,
          e.valorMaximo != null
            ? or(
                isNull(licitacao.valorEstimado),
                sql`${licitacao.valorEstimado} <= ${e.valorMaximo}`,
              )
            : undefined,
          !perfilMudou ? gt(licitacao.indexadoEm, e.comparadoAte!) : undefined,
          sql`1 - (${distancia}) >= ${perfilMudou ? SIMILARIDADE_MINIMA : SIMILARIDADE_MINIMA_RODADA}`,
          sql`not exists (select 1 from ${oportunidade} o where o.empresa_id = ${empresaId} and o.licitacao_id = ${licitacao.id})`,
        ),
      )
      .orderBy(asc(distancia))
      .limit(perfilMudou ? CANDIDATAS_INICIAL : CANDIDATAS_RODADA);

    let combinam = 0;
    if (candidatas.length > 0) {
      const gasto = await gastoComIaDesde(this.db, inicioDoDiaBrasilia());
      if (gasto >= this.limiteDiarioUsd)
        throw new LimiteDiarioAtingido(gasto, this.limiteDiarioUsd);

      const itens = await this.itensDe(candidatas.map((c) => c.id));
      for (let i = 0; i < candidatas.length; i += POR_TRIAGEM) {
        const lote = candidatas.slice(i, i + POR_TRIAGEM);
        const paraTriagem: LicitacaoParaTriagem[] = lote.map((c) => ({
          objeto: c.objeto,
          orgao: c.orgao,
          local: [c.municipio, c.uf].filter(Boolean).join('/'),
          valorEstimado: c.valorEstimado,
          itens: (itens.get(c.id) ?? []).map((it) => ({
            numero: it.numeroItem,
            descricao: it.descricao,
            exclusivaMeEpp: /exclusiv/i.test(it.beneficio ?? ''),
          })),
        }));
        const { triagem, uso } = await this.modelo.triar(
          { nome: e.nome, descricao: e.descricao, mePequena: e.mePequena },
          paraTriagem,
        );

        // O custo da chamada é dividido entre as licitações do lote.
        const parte = (n: number) => Math.round(n / lote.length);
        const linhas = triagem.avaliacoes
          .filter((a) => a.numero >= 1 && a.numero <= lote.length)
          .map((a) => {
            const c = lote[a.numero - 1]!;
            return {
              empresaId,
              licitacaoId: c.id,
              similaridade: c.similaridade,
              veredito: a.veredito,
              motivo: a.motivo,
              itens: a.itens,
              modelo: MODELO_LLM,
              tokensEntrada: parte(uso.tokensEntrada),
              tokensSaida: parte(uso.tokensSaida),
              custoUsd: Number((uso.custoUsd / lote.length).toFixed(6)),
              // Só o que combina vira aviso no sino.
              vistaEm: a.veredito === 'nao_combina' ? new Date() : null,
            };
          });
        if (linhas.length > 0) {
          await this.db.insert(oportunidade).values(linhas).onConflictDoNothing();
        }
        combinam += linhas.filter((l) => l.veredito !== 'nao_combina').length;
      }
    }

    await this.db.update(empresa).set({ comparadoAte: inicio }).where(eq(empresa.id, empresaId));
    this.logger.log(
      `empresa ${empresaId}: ${candidatas.length} candidatas, ${combinam} oportunidades`,
    );
    return { candidatas: candidatas.length, oportunidades: combinam };
  }

  /** Rodada periódica: indexa o que chegou da coleta e compara com todas as empresas. */
  async rodada() {
    await this.indexarPendentes();
    const empresas = await this.db.select({ id: empresa.id }).from(empresa);
    for (const { id } of empresas) {
      try {
        await this.compararEmpresa(id);
      } catch (erro) {
        if (erro instanceof LimiteDiarioAtingido) {
          this.logger.warn(erro.message);
          return;
        }
        throw erro;
      }
    }
  }

  private async itensDe(ids: number[]) {
    const porLicitacao = new Map<
      number,
      { numeroItem: number; descricao: string; beneficio: string | null }[]
    >();
    if (ids.length === 0) return porLicitacao;
    const linhas = await this.db
      .select({
        licitacaoId: itemLicitacao.licitacaoId,
        numeroItem: itemLicitacao.numeroItem,
        descricao: itemLicitacao.descricao,
        beneficio: itemLicitacao.beneficio,
      })
      .from(itemLicitacao)
      .where(inArray(itemLicitacao.licitacaoId, ids))
      .orderBy(asc(itemLicitacao.numeroItem));
    for (const l of linhas) {
      const lista = porLicitacao.get(l.licitacaoId) ?? [];
      lista.push(l);
      porLicitacao.set(l.licitacaoId, lista);
    }
    return porLicitacao;
  }
}
