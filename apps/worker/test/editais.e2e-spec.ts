import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarPdfDeTeste, DIMENSOES_EMBEDDING, type GeradorEmbeddings } from '@radar/ai';
import { asc, createDb, eq, schema, sql } from '@radar/db';
import { ClientePncp } from '@radar/pncp';
import { loadEnv } from '@radar/shared';
import { ColetaService } from '../src/coleta/coleta.service.js';
import { EditaisService } from '../src/editais/editais.service.js';

/**
 * Teste de integração do leitor de edital: PostgreSQL real (com pgvector),
 * PNCP simulado e embeddings falsos (o modelo real é testado à parte).
 */
const { licitacao, documento, trecho } = schema;

const URL_ARQUIVOS =
  'https://pncp.gov.br/pncp-api/v1/orgaos/00000000000191/compras/2026/1/arquivos';

const edital = criarPdfDeTeste([
  'EDITAL DE PREGÃO ELETRÔNICO Nº 1/2026\nObjeto: aquisição de notebooks para as escolas municipais.',
  'HABILITAÇÃO\nA licitante deverá apresentar atestado de capacidade técnica e certidão negativa.',
]);
const escaneado = criarPdfDeTeste(['', '', '']);

/** Embedding falso: determinístico, com o tamanho certo e comprimento 1. */
const embeddingsFalsos: GeradorEmbeddings = {
  passagens: async (textos) => textos.map(vetorFalso),
  consulta: async (texto) => vetorFalso(texto),
};
function vetorFalso(texto: string): number[] {
  const v = Array.from({ length: DIMENSOES_EMBEDDING }, (_, i) => ((texto.length + i) % 7) + 1);
  const norma = Math.hypot(...v);
  return v.map((x) => x / norma);
}

function pncpFalso() {
  const arquivos: Record<string, Uint8Array> = {
    '1': edital,
    '2': new TextEncoder().encode('Rar!\x1a\x07\x00conteudo'),
    '3': edital, // o mesmo edital publicado de novo
    '5': escaneado,
  };
  const fetch = vi.fn(async (entrada: string | URL | Request) => {
    const n = String(entrada).split('/').at(-1)!;
    const bytes = arquivos[n];
    return bytes ? new Response(Buffer.from(bytes)) : new Response('não existe', { status: 404 });
  });
  const cliente = new ClientePncp({
    fetch: fetch as unknown as typeof globalThis.fetch,
    dormir: async () => undefined,
  });
  return { cliente, fetch };
}

describe('EditaisService (integração com PostgreSQL)', () => {
  const conexao = createDb(loadEnv().DATABASE_URL, { max: 2 });
  const db = conexao.db;
  let pasta: string;
  let licitacaoId: number;

  beforeEach(async () => {
    await db.execute(sql`truncate ${licitacao} restart identity cascade`);
    pasta = await mkdtemp(join(tmpdir(), 'radar-arquivos-'));
    const [lic] = await db
      .insert(licitacao)
      .values({
        numeroControlePncp: '00000000000191-1-000001/2026',
        orgaoCnpj: '00000000000191',
        orgaoNome: 'PREFEITURA DE TESTE',
        anoCompra: 2026,
        sequencialCompra: 1,
        modalidadeId: 6,
        modalidadeNome: 'Pregão - Eletrônico',
        objeto: 'Aquisição de notebooks',
        dadosBrutos: {},
        detalhadoEm: new Date(),
      })
      .returning({ id: licitacao.id });
    licitacaoId = lic!.id;
    const doc = (sequencial: number, tipoId: number, tipoNome: string, titulo: string) => ({
      licitacaoId,
      sequencial,
      tipoId,
      tipoNome,
      titulo,
      url: `${URL_ARQUIVOS}/${sequencial}`,
    });
    await db
      .insert(documento)
      .values([
        doc(1, 2, 'Edital', 'Edital.pdf'),
        doc(2, 16, 'Outros Documentos', 'Anexo I - planilha.rar'),
        doc(3, 16, 'Outros Documentos', 'Edital - republicação.pdf'),
        doc(4, 16, 'Outros Documentos', 'ATA DE HABILITACAO'),
        doc(5, 4, 'Termo de Referência', 'TR escaneado.pdf'),
      ]);
  });

  afterEach(() => rm(pasta, { recursive: true, force: true }));
  afterAll(() => conexao.close());

  function criarServico(cliente: ClientePncp) {
    return new EditaisService(db, cliente, new ColetaService(db, cliente), embeddingsFalsos, pasta);
  }

  it('lê o edital, guarda trechos com página e embedding, e classifica os demais', async () => {
    const { cliente, fetch } = pncpFalso();

    await criarServico(cliente).lerEdital(licitacaoId);

    const docs = await db
      .select({ sequencial: documento.sequencial, status: documento.status, hash: documento.hash })
      .from(documento)
      .orderBy(asc(documento.sequencial));
    expect(docs.map((d) => [d.sequencial, d.status])).toEqual([
      [1, 'processado'],
      [2, 'nao_suportado'],
      [3, 'duplicado'],
      [4, 'ignorado'],
      [5, 'sem_texto'],
    ]);
    // A ata nunca é baixada.
    expect(fetch.mock.calls.map(([url]) => String(url).split('/').at(-1))).not.toContain('4');

    const trechos = await db.select().from(trecho).orderBy(asc(trecho.ordem));
    expect(trechos.length).toBeGreaterThanOrEqual(2);
    expect(trechos.map((t) => t.pagina)).toEqual([1, 2]);
    expect(trechos[1]!.texto).toContain('atestado de capacidade técnica');
    expect(trechos[0]!.embedding).toHaveLength(DIMENSOES_EMBEDDING);

    // O PDF fica guardado pelo hash, para a página da licitação poder mostrá-lo.
    expect(existsSync(join(pasta, `${docs[0]!.hash}.pdf`))).toBe(true);
  });

  it('a busca por palavras acha o trecho com radicais e sem acentos', async () => {
    await criarServico(pncpFalso().cliente).lerEdital(licitacaoId);

    const achados = await db
      .select({ pagina: trecho.pagina })
      .from(trecho)
      .where(
        sql`${trecho.tsv} @@ websearch_to_tsquery('portuguese', f_unaccent('atestados tecnicos'))`,
      );
    expect(achados).toEqual([{ pagina: 2 }]);
  });

  it('não lê de novo o que já foi lido, mas tenta de novo o que falhou', async () => {
    const primeiro = pncpFalso();
    await criarServico(primeiro.cliente).lerEdital(licitacaoId);
    await db.update(documento).set({ status: 'falhou' }).where(eq(documento.sequencial, 5));

    const segundo = pncpFalso();
    const resultado = await criarServico(segundo.cliente).lerEdital(licitacaoId);

    expect(resultado!.documentos.map((d) => d.status)).toEqual(['sem_texto']);
    expect(segundo.fetch).toHaveBeenCalledTimes(1);
    const [{ total }] = (await db.execute(
      sql`select count(*)::int as total from trecho`,
    )) as unknown as [{ total: number }];
    expect(total).toBe(2);
  });

  it('registra a falha de download sem derrubar os outros documentos', async () => {
    await db
      .update(documento)
      .set({ url: `${URL_ARQUIVOS}/99` })
      .where(eq(documento.sequencial, 5));

    await criarServico(pncpFalso().cliente).lerEdital(licitacaoId);

    const [tr] = await db.select().from(documento).where(eq(documento.sequencial, 5));
    expect(tr).toMatchObject({ status: 'falhou' });
    expect(tr!.erro).toContain('404');
    const [ed] = await db.select().from(documento).where(eq(documento.sequencial, 1));
    expect(ed).toMatchObject({ status: 'processado' });
  });
});
