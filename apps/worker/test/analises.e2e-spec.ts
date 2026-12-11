import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  calcularCusto,
  criarPdfDeTeste,
  DIMENSOES_EMBEDDING,
  type Ficha,
  type GeradorEmbeddings,
  type ModeloLinguagem,
} from '@radar/ai';
import { createDb, schema, sql } from '@radar/db';
import { ClientePncp } from '@radar/pncp';
import { loadEnv } from '@radar/shared';
import { AnalisesService, LimiteDiarioAtingido } from '../src/analises/analises.service.js';
import { ColetaService } from '../src/coleta/coleta.service.js';
import { EditaisService } from '../src/editais/editais.service.js';

/** Ficha do edital (integração): PostgreSQL real, PNCP e LLM simulados. Nenhum custo. */
const { licitacao, documento, analiseEdital, perguntaEdital } = schema;

const edital = criarPdfDeTeste([
  'EDITAL DE PREGÃO ELETRÔNICO Nº 1/2026\nObjeto: aquisição de notebooks para as escolas municipais de ensino fundamental.',
  'HABILITAÇÃO\nA licitante deverá apresentar atestado de capacidade técnica e certidões negativas de débitos.',
]);

const embeddingsFalsos: GeradorEmbeddings = {
  passagens: async (textos) => textos.map(() => vetorUnitario()),
  consulta: async () => vetorUnitario(),
};
function vetorUnitario() {
  const v = new Array<number>(DIMENSOES_EMBEDDING).fill(0);
  v[0] = 1;
  return v;
}

const fichaExemplo: Ficha = {
  resumo: 'A prefeitura quer comprar notebooks para escolas.',
  prazos: [],
  documentosExigidos: [
    {
      nome: 'Atestado de capacidade técnica',
      categoria: 'qualificacao_tecnica',
      documento: 'Edital.pdf',
      pagina: 2,
    },
  ],
  requisitosTecnicos: [],
  beneficioMeEpp: {
    existe: false,
    detalhe: 'não informado no edital',
    documento: null,
    pagina: null,
  },
  garantia: { exigida: false, detalhe: 'não informado no edital', documento: null, pagina: null },
  riscos: [],
  nota: 8,
  justificativaNota: 'Poucos documentos e objeto simples.',
};

describe('AnalisesService (integração com PostgreSQL)', () => {
  const conexao = createDb(loadEnv().DATABASE_URL, { max: 2 });
  const db = conexao.db;
  let pasta: string;
  let licitacaoId: number;
  let textosRecebidos: string[];

  const modeloFalso: ModeloLinguagem = {
    gerarFicha: async (texto) => {
      textosRecebidos.push(texto);
      return { ficha: fichaExemplo, uso: calcularCusto(30_000, 4_000) };
    },
    triar: async () => {
      throw new Error('não usado aqui');
    },
    responder: async () => {
      throw new Error('não usado aqui');
    },
  };

  function criarServico(limiteDiario = 1) {
    const fetch = vi.fn(async () => new Response(Buffer.from(edital)));
    const pncp = new ClientePncp({
      fetch: fetch as unknown as typeof globalThis.fetch,
      dormir: async () => undefined,
    });
    const editais = new EditaisService(
      db,
      pncp,
      new ColetaService(db, pncp),
      embeddingsFalsos,
      pasta,
    );
    return new AnalisesService(db, editais, modeloFalso, pasta, limiteDiario);
  }

  beforeEach(async () => {
    textosRecebidos = [];
    await db.execute(sql`truncate ${licitacao} restart identity cascade`);
    pasta = await mkdtemp(join(tmpdir(), 'radar-analises-'));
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
    await db.insert(documento).values({
      licitacaoId,
      sequencial: 1,
      tipoId: 2,
      tipoNome: 'Edital',
      titulo: 'Edital.pdf',
      url: 'https://pncp.gov.br/pncp-api/v1/orgaos/1/compras/2026/1/arquivos/1',
    });
  });

  afterEach(() => rm(pasta, { recursive: true, force: true }));
  afterAll(() => conexao.close());

  it('lê o edital se preciso, manda o texto com páginas ao modelo e guarda a ficha com o custo', async () => {
    const resultado = await criarServico().gerarFicha(licitacaoId);

    expect(resultado).toMatchObject({ nota: 8, custoUsd: 0.005, textoParcial: false });
    expect(textosRecebidos[0]).toContain('=== Edital.pdf | página 2 ===');
    expect(textosRecebidos[0]).toContain('atestado de capacidade técnica');

    const [analise] = await db.select().from(analiseEdital);
    expect(analise).toMatchObject({
      licitacaoId,
      nota: 8,
      modelo: 'claude-haiku-5-5',
      tokensEntrada: 30_000,
      tokensSaida: 4_000,
      custoUsd: 0.005,
    });
    expect((analise!.ficha as Ficha).documentosExigidos[0]!.pagina).toBe(2);
  });

  it('gerar de novo substitui a ficha em vez de duplicar', async () => {
    const servico = criarServico();
    await servico.gerarFicha(licitacaoId);
    await servico.gerarFicha(licitacaoId);
    expect(await db.select().from(analiseEdital)).toHaveLength(1);
  });

  it('recusa quando o gasto do dia já passou do teto, sem chamar o modelo', async () => {
    await db.insert(perguntaEdital).values({
      licitacaoId,
      pergunta: 'x',
      resposta: 'y',
      encontrou: true,
      citacoes: [],
      modelo: 'claude-haiku-5-5',
      tokensEntrada: 1,
      tokensSaida: 1,
      custoUsd: 0.02,
    });

    await expect(criarServico(0.01).gerarFicha(licitacaoId)).rejects.toThrow(LimiteDiarioAtingido);
    expect(textosRecebidos).toHaveLength(0);
  });
});
