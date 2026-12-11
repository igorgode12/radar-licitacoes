import {
  calcularCusto,
  DIMENSOES_EMBEDDING,
  type GeradorEmbeddings,
  type LicitacaoParaTriagem,
  type ModeloLinguagem,
} from '@radar/ai';
import { createDb, eq, schema, sql } from '@radar/db';
import { loadEnv } from '@radar/shared';
import { LimiteDiarioAtingido } from '../src/analises/analises.service.js';
import { MatchService } from '../src/match/match.service.js';

/** Match empresa × licitação (integração): PostgreSQL real, embeddings e LLM falsos. */
const { licitacao, itemLicitacao, empresa, oportunidade } = schema;

/** Vetor unitário apontando para um "assunto": mesmo assunto = parecença 1; outro = 0. */
function assunto(indice: number) {
  const v = new Array<number>(DIMENSOES_EMBEDDING).fill(0);
  v[indice] = 1;
  return v;
}
const INFORMATICA = 0;
const OBRAS = 1;

const embeddingsFalsos: GeradorEmbeddings = {
  passagens: async (textos) =>
    textos.map((t) => assunto(/notebook|computador/i.test(t) ? INFORMATICA : OBRAS)),
  consulta: async () => assunto(INFORMATICA),
};

describe('MatchService (integração com PostgreSQL)', () => {
  const conexao = createDb(loadEnv().DATABASE_URL, { max: 2 });
  const db = conexao.db;
  let triagens: LicitacaoParaTriagem[][];
  let empresaId: number;

  const modeloFalso: ModeloLinguagem = {
    gerarFicha: async () => {
      throw new Error('não usado aqui');
    },
    responder: async () => {
      throw new Error('não usado aqui');
    },
    triar: async (_empresa, licitacoes) => {
      triagens.push(licitacoes);
      return {
        triagem: {
          avaliacoes: licitacoes.map((l, i) => ({
            numero: i + 1,
            veredito: /notebook/i.test(l.objeto) ? ('combina' as const) : ('nao_combina' as const),
            motivo: 'motivo de teste',
            itens: l.itens.map((it) => it.numero),
          })),
        },
        uso: calcularCusto(4_000, 400),
      };
    },
  };

  const servico = (limite = 1) => new MatchService(db, embeddingsFalsos, modeloFalso, limite);

  async function criarLicitacao(seq: number, objeto: string, uf: string, item?: string) {
    const [l] = await db
      .insert(licitacao)
      .values({
        numeroControlePncp: `00000000000191-1-00000${seq}/2026`,
        orgaoCnpj: '00000000000191',
        orgaoNome: 'PREFEITURA DE TESTE',
        uf,
        municipio: 'Cidade',
        anoCompra: 2026,
        sequencialCompra: seq,
        modalidadeId: 6,
        modalidadeNome: 'Pregão - Eletrônico',
        objeto,
        valorEstimado: 100_000,
        dataEncerramentoProposta: new Date(Date.now() + 10 * 24 * 3600_000),
        dadosBrutos: {},
      })
      .returning({ id: licitacao.id });
    if (item) {
      await db.insert(itemLicitacao).values({
        licitacaoId: l!.id,
        numeroItem: 1,
        descricao: item,
        beneficio: 'Participação exclusiva para ME/EPP',
      });
    }
    return l!.id;
  }

  beforeEach(async () => {
    triagens = [];
    await db.execute(sql`truncate ${licitacao}, ${empresa} restart identity cascade`);
    const [e] = await db
      .insert(empresa)
      .values({
        chave: '00000000-0000-4000-8000-000000000001',
        nome: 'TecnoSul',
        descricao: 'Revenda de notebooks e computadores',
        ufs: ['SC'],
      })
      .returning({ id: empresa.id });
    empresaId = e!.id;
  });

  afterAll(() => conexao.close());

  it('indexa as licitações abertas usando objeto e itens', async () => {
    const id = await criarLicitacao(1, 'Aquisição de equipamentos', 'SC', 'Notebook 16 GB');
    expect(await servico().indexarPendentes()).toBe(1);
    const [l] = await db.select().from(licitacao).where(eq(licitacao.id, id));
    // O item "Notebook" fez o texto cair no assunto informática.
    expect(l!.embedding![INFORMATICA]).toBe(1);
    expect(l!.indexadoEm).not.toBeNull();
  });

  it('manda à IA só as parecidas e no estado da empresa, e grava o veredito com custo', async () => {
    const notebooks = await criarLicitacao(1, 'Compra de notebooks', 'SC', 'Notebook i5');
    await criarLicitacao(2, 'Reforma da escola', 'SC'); // outro assunto
    await criarLicitacao(3, 'Compra de notebooks', 'RS'); // estado que a empresa não atende
    await servico().indexarPendentes();

    const resultado = await servico().compararEmpresa(empresaId);

    expect(resultado).toEqual({ candidatas: 1, oportunidades: 1 });
    expect(triagens).toHaveLength(1);
    expect(triagens[0]![0]!.itens[0]).toMatchObject({ numero: 1, exclusivaMeEpp: true });
    const [o] = await db.select().from(oportunidade);
    expect(o).toMatchObject({
      empresaId,
      licitacaoId: notebooks,
      veredito: 'combina',
      itens: [1],
      vistaEm: null,
      custoUsd: 0.0006,
    });
  });

  it('na rodada seguinte só compara licitações novas', async () => {
    await criarLicitacao(1, 'Compra de notebooks', 'SC');
    await servico().indexarPendentes();
    await servico().compararEmpresa(empresaId);
    expect(triagens).toHaveLength(1);

    await servico().compararEmpresa(empresaId);
    expect(triagens).toHaveLength(1);

    await criarLicitacao(2, 'Mais notebooks para a secretaria', 'SC');
    await servico().rodada();
    expect(triagens).toHaveLength(2);
    expect(triagens[1]!.map((l) => l.objeto)).toEqual(['Mais notebooks para a secretaria']);
  });

  it('o que não combina não acende o sino', async () => {
    await criarLicitacao(1, 'Computadores para a escola', 'SC'); // parecido, mas o falso diz não
    await servico().indexarPendentes();
    await servico().compararEmpresa(empresaId);
    const [o] = await db.select().from(oportunidade);
    expect(o!.veredito).toBe('nao_combina');
    expect(o!.vistaEm).not.toBeNull();
  });

  it('respeita o teto de gasto do dia', async () => {
    await criarLicitacao(1, 'Compra de notebooks', 'SC');
    await servico().indexarPendentes();
    await expect(servico(0).compararEmpresa(empresaId)).rejects.toThrow(LimiteDiarioAtingido);
    expect(triagens).toHaveLength(0);
  });
});
