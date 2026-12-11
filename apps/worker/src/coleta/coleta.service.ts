import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, isNull, lte, or, schema, sql, type Database } from '@radar/db';
import { ClientePncp } from '@radar/pncp';
import { DB } from '../infra.js';
import { mapearDocumento, mapearItem, mapearLicitacao, semDuplicatas } from './mapeamento.js';

const { licitacao, itemLicitacao, documento, execucaoColeta } = schema;

/** Monta `set coluna = excluded.coluna` para o upsert (nomes em snake_case no banco). */
function excluded(colunas: string[]) {
  const snake = (nome: string) => nome.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`);
  return Object.fromEntries(colunas.map((c) => [c, sql.raw(`excluded.${snake(c)}`)]));
}

const COLUNAS_LICITACAO = [
  'orgaoCnpj',
  'orgaoNome',
  'unidadeNome',
  'uf',
  'municipio',
  'codigoIbge',
  'numeroCompra',
  'modalidadeId',
  'modalidadeNome',
  'modoDisputa',
  'situacao',
  'objeto',
  'informacaoComplementar',
  'valorEstimado',
  'srp',
  'dataPublicacao',
  'dataAberturaProposta',
  'dataEncerramentoProposta',
  'atualizadoNoPncpEm',
  'linkOrigem',
  'dadosBrutos',
  'coletadoEm',
];

export interface ResultadoColeta {
  execucaoId: number;
  paginas: number;
  registros: number;
  novos: number;
}

@Injectable()
export class ColetaService {
  private readonly logger = new Logger(ColetaService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly pncp: ClientePncp,
  ) {}

  /**
   * Varre todas as licitações com propostas abertas no país e grava/atualiza no banco.
   * Idempotente: rodar duas vezes não duplica nada (upsert por número de controle do PNCP).
   */
  async coletarPropostasAbertas(
    opcoes: {
      limitePaginas?: number;
      aoAvancar?: (pagina: number, total: number) => void;
      /** Chamado com os IDs das licitações novas de cada página (para já detalhá-las). */
      aoGravarNovas?: (ids: number[]) => Promise<void>;
    } = {},
  ): Promise<ResultadoColeta> {
    // Uma execução que ficou "em andamento" foi interrompida (ex.: o worker reiniciou).
    await this.db
      .update(execucaoColeta)
      .set({ status: 'interrompida', finalizadaEm: new Date() })
      .where(eq(execucaoColeta.status, 'em_andamento'));

    const [execucao] = await this.db
      .insert(execucaoColeta)
      .values({ tipo: 'propostas-abertas' })
      .returning({ id: execucaoColeta.id });
    const execucaoId = execucao!.id;

    // Algumas licitações têm encerramento em anos futuros; 3 anos cobre todas as abertas.
    const dataFinal = new Date();
    dataFinal.setFullYear(dataFinal.getFullYear() + 3);

    let paginas = 0;
    let registros = 0;
    let novos = 0;
    try {
      for await (const pagina of this.pncp.paginar((n) =>
        this.pncp.listarPropostasAbertas({ dataFinal, pagina: n }),
      )) {
        const linhas = semDuplicatas(pagina.data.map(mapearLicitacao), (l) => l.numeroControlePncp);
        const gravadas = await this.db
          .insert(licitacao)
          .values(linhas)
          .onConflictDoUpdate({
            target: licitacao.numeroControlePncp,
            set: excluded(COLUNAS_LICITACAO),
          })
          // xmax = 0 só é verdade para linhas recém-inseridas (truque do PostgreSQL).
          .returning({ id: licitacao.id, inserida: sql<boolean>`(xmax = 0)` });

        paginas += 1;
        registros += gravadas.length;
        const idsNovos = gravadas.filter((g) => g.inserida).map((g) => g.id);
        novos += idsNovos.length;
        if (idsNovos.length > 0) await opcoes.aoGravarNovas?.(idsNovos);
        opcoes.aoAvancar?.(pagina.numeroPagina, pagina.totalPaginas);

        if (paginas % 20 === 0) {
          this.logger.log(`página ${pagina.numeroPagina}/${pagina.totalPaginas} (${registros})`);
          await this.atualizarExecucao(execucaoId, { paginas, registros, novos });
        }
        if (opcoes.limitePaginas && paginas >= opcoes.limitePaginas) break;
      }

      await this.atualizarExecucao(execucaoId, {
        paginas,
        registros,
        novos,
        status: 'concluida',
        finalizadaEm: new Date(),
      });
      this.logger.log(`coleta concluída: ${registros} licitações, ${novos} novas`);
      return { execucaoId, paginas, registros, novos };
    } catch (erro) {
      await this.atualizarExecucao(execucaoId, {
        paginas,
        registros,
        novos,
        status: 'falhou',
        finalizadaEm: new Date(),
        erro: String(erro).slice(0, 1000),
      });
      throw erro;
    }
  }

  /** IDs das licitações que nunca foram detalhadas ou mudaram no PNCP desde o último detalhe. */
  async pendentesDeDetalhe(limite = 50_000): Promise<number[]> {
    const linhas = await this.db
      .select({ id: licitacao.id })
      .from(licitacao)
      .where(
        or(isNull(licitacao.detalhadoEm), lte(licitacao.detalhadoEm, licitacao.atualizadoNoPncpEm)),
      )
      .orderBy(licitacao.dataEncerramentoProposta)
      .limit(limite);
    return linhas.map((l) => l.id);
  }

  /** Busca itens e documentos de uma licitação e grava no banco. */
  async detalhar(licitacaoId: number): Promise<{ itens: number; documentos: number } | null> {
    const [alvo] = await this.db
      .select({
        cnpj: licitacao.orgaoCnpj,
        ano: licitacao.anoCompra,
        sequencial: licitacao.sequencialCompra,
      })
      .from(licitacao)
      .where(eq(licitacao.id, licitacaoId));
    if (!alvo) return null;

    const [itens, arquivos] = [
      await this.pncp.listarItens(alvo),
      await this.pncp.listarArquivos(alvo),
    ];

    await this.db.transaction(async (tx) => {
      const linhasItens = semDuplicatas(
        itens.map((i) => mapearItem(licitacaoId, i)),
        (i) => String(i.numeroItem),
      );
      if (linhasItens.length > 0) {
        await tx
          .insert(itemLicitacao)
          .values(linhasItens)
          .onConflictDoUpdate({
            target: [itemLicitacao.licitacaoId, itemLicitacao.numeroItem],
            set: excluded([
              'descricao',
              'quantidade',
              'unidadeMedida',
              'valorUnitarioEstimado',
              'valorTotal',
              'materialOuServico',
              'beneficio',
              'criterioJulgamento',
            ]),
          });
      }

      const linhasDocs = semDuplicatas(
        arquivos.map((a) => mapearDocumento(licitacaoId, a)),
        (d) => String(d.sequencial),
      );
      if (linhasDocs.length > 0) {
        await tx
          .insert(documento)
          .values(linhasDocs)
          .onConflictDoUpdate({
            target: [documento.licitacaoId, documento.sequencial],
            set: excluded(['titulo', 'tipoId', 'tipoNome', 'url', 'publicadoEm', 'ativo']),
          });
      }

      await tx
        .update(licitacao)
        // indexadoEm = null: o índice de significado é refeito agora que os itens chegaram.
        .set({ detalhadoEm: new Date(), indexadoEm: null })
        .where(and(eq(licitacao.id, licitacaoId)));
    });

    return { itens: itens.length, documentos: arquivos.length };
  }

  private async atualizarExecucao(
    id: number,
    dados: Partial<typeof execucaoColeta.$inferInsert>,
  ): Promise<void> {
    await this.db.update(execucaoColeta).set(dados).where(eq(execucaoColeta.id, id));
  }
}
