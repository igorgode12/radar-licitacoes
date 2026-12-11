import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, lte, or, schema, sql } from '@radar/db';
import { InfraService } from '../infra/infra.module.js';
import type { Filtros } from './filtros.js';

const { licitacao, itemLicitacao, documento, execucaoColeta } = schema;

/** Colunas devolvidas na listagem (sem os dados brutos, que são pesados). */
const resumo = {
  id: licitacao.id,
  numeroControlePncp: licitacao.numeroControlePncp,
  objeto: licitacao.objeto,
  orgaoNome: licitacao.orgaoNome,
  uf: licitacao.uf,
  municipio: licitacao.municipio,
  modalidadeId: licitacao.modalidadeId,
  modalidadeNome: licitacao.modalidadeNome,
  valorEstimado: licitacao.valorEstimado,
  srp: licitacao.srp,
  dataPublicacao: licitacao.dataPublicacao,
  dataAberturaProposta: licitacao.dataAberturaProposta,
  dataEncerramentoProposta: licitacao.dataEncerramentoProposta,
};

/** Escapa % e _ para a busca por texto não virar curinga. */
const escaparLike = (texto: string) => texto.replace(/[\\%_]/g, (c) => `\\${c}`);

@Injectable()
export class LicitacoesService {
  constructor(private readonly infra: InfraService) {}

  async listar(filtros: Filtros, agora = new Date()) {
    const condicoes = [
      // Só licitações que ainda recebem propostas.
      gte(licitacao.dataEncerramentoProposta, agora),
      filtros.uf ? eq(licitacao.uf, filtros.uf) : undefined,
      filtros.modalidade ? eq(licitacao.modalidadeId, filtros.modalidade) : undefined,
      filtros.valorMin !== undefined ? gte(licitacao.valorEstimado, filtros.valorMin) : undefined,
      filtros.valorMax !== undefined ? lte(licitacao.valorEstimado, filtros.valorMax) : undefined,
      filtros.encerraAte
        ? lte(licitacao.dataEncerramentoProposta, new Date(`${filtros.encerraAte}T23:59:59-03:00`))
        : undefined,
      filtros.busca ? this.buscaSemAcento(filtros.busca) : undefined,
    ];
    const where = and(...condicoes);

    const ordem = {
      encerramento: [asc(licitacao.dataEncerramentoProposta), asc(licitacao.id)],
      valor: [sql`${licitacao.valorEstimado} desc nulls last`, asc(licitacao.id)],
      recentes: [desc(licitacao.dataPublicacao), desc(licitacao.id)],
    }[filtros.ordem];

    const db = this.infra.db;
    const [itens, [totalLinha]] = await Promise.all([
      db
        .select(resumo)
        .from(licitacao)
        .where(where)
        .orderBy(...ordem)
        .limit(filtros.tamanho)
        .offset((filtros.pagina - 1) * filtros.tamanho),
      db.select({ total: count() }).from(licitacao).where(where),
    ]);

    const total = totalLinha?.total ?? 0;
    return {
      itens,
      total,
      pagina: filtros.pagina,
      tamanho: filtros.tamanho,
      totalPaginas: Math.ceil(total / filtros.tamanho),
    };
  }

  /** Procura o texto no objeto e no órgão, sem diferenciar maiúsculas nem acentos. */
  private buscaSemAcento(busca: string) {
    const padrao = `%${escaparLike(busca)}%`;
    return or(
      sql`unaccent(${licitacao.objeto}) ilike unaccent(${padrao})`,
      sql`unaccent(${licitacao.orgaoNome}) ilike unaccent(${padrao})`,
    );
  }

  async detalhe(id: number) {
    const db = this.infra.db;
    const [registro] = await db
      .select({
        ...resumo,
        orgaoCnpj: licitacao.orgaoCnpj,
        unidadeNome: licitacao.unidadeNome,
        numeroCompra: licitacao.numeroCompra,
        anoCompra: licitacao.anoCompra,
        sequencialCompra: licitacao.sequencialCompra,
        modoDisputa: licitacao.modoDisputa,
        situacao: licitacao.situacao,
        informacaoComplementar: licitacao.informacaoComplementar,
        linkOrigem: licitacao.linkOrigem,
        detalhadoEm: licitacao.detalhadoEm,
      })
      .from(licitacao)
      .where(eq(licitacao.id, id));
    if (!registro) return null;

    const [itens, documentos] = await Promise.all([
      db
        .select()
        .from(itemLicitacao)
        .where(eq(itemLicitacao.licitacaoId, id))
        .orderBy(asc(itemLicitacao.numeroItem)),
      db
        .select()
        .from(documento)
        .where(and(eq(documento.licitacaoId, id), eq(documento.ativo, true)))
        .orderBy(asc(documento.sequencial)),
    ]);

    const linkPncp = `https://pncp.gov.br/app/editais/${registro.orgaoCnpj}/${registro.anoCompra}/${registro.sequencialCompra}`;
    return { ...registro, linkPncp, itens, documentos };
  }

  /** Números gerais para a página inicial e o painel público. */
  async estatisticas(agora = new Date()) {
    const db = this.infra.db;
    const abertas = gte(licitacao.dataEncerramentoProposta, agora);
    const [[totais], porUf, porModalidade, [ultimaColeta]] = await Promise.all([
      db
        .select({
          abertas: count(),
          valorTotal: sql<number>`coalesce(sum(${licitacao.valorEstimado}), 0)::float8`,
        })
        .from(licitacao)
        .where(abertas),
      db
        .select({ uf: licitacao.uf, total: count() })
        .from(licitacao)
        .where(abertas)
        .groupBy(licitacao.uf)
        .orderBy(desc(count())),
      db
        .select({ id: licitacao.modalidadeId, nome: licitacao.modalidadeNome, total: count() })
        .from(licitacao)
        .where(abertas)
        .groupBy(licitacao.modalidadeId, licitacao.modalidadeNome)
        .orderBy(desc(count())),
      db
        .select()
        .from(execucaoColeta)
        .where(eq(execucaoColeta.status, 'concluida'))
        .orderBy(desc(execucaoColeta.finalizadaEm))
        .limit(1),
    ]);
    return { ...totais, porUf, porModalidade, ultimaColeta: ultimaColeta ?? null };
  }
}
