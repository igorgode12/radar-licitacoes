import { createDb, eq, schema, sql } from '@radar/db';
import { ClientePncp, type ContratacaoPncp } from '@radar/pncp';
import { loadEnv } from '@radar/shared';
import { ColetaService } from '../src/coleta/coleta.service.js';

/**
 * Teste de integração da coleta: banco PostgreSQL real, PNCP simulado.
 * Precisa do banco no ar e migrado (`pnpm db:up && pnpm db:migrate`).
 */
const { licitacao, itemLicitacao, documento, execucaoColeta } = schema;

function contratacao(seq: number, objeto = `Objeto ${seq}`): ContratacaoPncp {
  return {
    numeroControlePNCP: `00000000000191-1-${String(seq).padStart(6, '0')}/2026`,
    anoCompra: 2026,
    sequencialCompra: seq,
    objetoCompra: objeto,
    modalidadeId: 6,
    modalidadeNome: 'Pregão - Eletrônico',
    valorTotalEstimado: 1000 * seq,
    dataEncerramentoProposta: '2026-12-20T09:00:00',
    dataAtualizacaoGlobal: '2026-12-10T10:00:00',
    orgaoEntidade: { cnpj: '00000000000191', razaoSocial: 'ORGAO TESTE' },
    unidadeOrgao: { ufSigla: 'SP', municipioNome: 'São Paulo' },
  };
}

function respostaJson(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200 });
}

/** Simula a API do PNCP: 2 páginas de propostas, com uma licitação repetida entre elas. */
function pncpFalso(paginas: ContratacaoPncp[][]) {
  const fetch = vi.fn(async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    if (url.pathname.endsWith('/itens')) {
      return respostaJson([{ numeroItem: 1, descricao: 'Notebook', quantidade: 10 }]);
    }
    if (url.pathname.endsWith('/arquivos')) {
      return respostaJson([
        { sequencialDocumento: 1, titulo: 'edital.pdf', tipoDocumentoNome: 'Edital', url: 'x' },
      ]);
    }
    const n = Number(url.searchParams.get('pagina'));
    return respostaJson({
      data: paginas[n - 1] ?? [],
      totalRegistros: paginas.flat().length,
      totalPaginas: paginas.length,
      numeroPagina: n,
      paginasRestantes: paginas.length - n,
      empty: false,
    });
  });
  return new ClientePncp({
    fetch: fetch as unknown as typeof globalThis.fetch,
    dormir: async () => undefined,
  });
}

describe('ColetaService (integração com PostgreSQL)', () => {
  const conexao = createDb(loadEnv().DATABASE_URL, { max: 2 });
  const db = conexao.db;

  beforeEach(async () => {
    await db.execute(
      sql`truncate ${licitacao}, ${itemLicitacao}, ${documento}, ${execucaoColeta} restart identity cascade`,
    );
  });

  afterAll(() => conexao.close());

  it('grava todas as páginas, ignora duplicatas e registra a execução', async () => {
    const servico = new ColetaService(
      db,
      pncpFalso([
        [contratacao(1), contratacao(2)],
        [contratacao(2), contratacao(3)],
      ]),
    );

    const resultado = await servico.coletarPropostasAbertas();

    expect(resultado).toMatchObject({ paginas: 2, novos: 3 });
    const [{ total }] = (await db.execute(
      sql`select count(*)::int as total from licitacao`,
    )) as unknown as [{ total: number }];
    expect(total).toBe(3);

    const [execucao] = await db.select().from(execucaoColeta);
    expect(execucao).toMatchObject({ status: 'concluida', paginas: 2, novos: 3 });
  });

  it('avisa as licitações novas de cada página e marca execuções interrompidas', async () => {
    await db.insert(execucaoColeta).values({ tipo: 'propostas-abertas' });
    const avisadas: number[][] = [];

    await new ColetaService(
      db,
      pncpFalso([
        [contratacao(1), contratacao(2)],
        [contratacao(2), contratacao(3)],
      ]),
    ).coletarPropostasAbertas({ aoGravarNovas: async (ids) => void avisadas.push(ids) });

    expect(avisadas.map((ids) => ids.length)).toEqual([2, 1]);
    const execucoes = await db.select().from(execucaoColeta).orderBy(execucaoColeta.id);
    expect(execucoes.map((e) => e.status)).toEqual(['interrompida', 'concluida']);
  });

  it('é idempotente: rodar de novo atualiza em vez de duplicar', async () => {
    await new ColetaService(
      db,
      pncpFalso([[contratacao(1), contratacao(2)]]),
    ).coletarPropostasAbertas();
    const segunda = await new ColetaService(
      db,
      pncpFalso([[contratacao(1, 'Objeto corrigido'), contratacao(2)]]),
    ).coletarPropostasAbertas();

    expect(segunda.novos).toBe(0);
    const [linha] = await db
      .select({ objeto: licitacao.objeto })
      .from(licitacao)
      .where(eq(licitacao.sequencialCompra, 1));
    expect(linha?.objeto).toBe('Objeto corrigido');
  });

  it('detalha a licitação (itens e documentos) e sai da lista de pendentes', async () => {
    const servico = new ColetaService(db, pncpFalso([[contratacao(1)]]));
    await servico.coletarPropostasAbertas();
    const [id] = await servico.pendentesDeDetalhe();

    await expect(servico.detalhar(id!)).resolves.toEqual({ itens: 1, documentos: 1 });
    await expect(servico.detalhar(id!)).resolves.toEqual({ itens: 1, documentos: 1 });

    expect(await db.select().from(itemLicitacao)).toHaveLength(1);
    expect(await db.select().from(documento)).toHaveLength(1);
    expect(await servico.pendentesDeDetalhe()).toEqual([]);
  });
});
