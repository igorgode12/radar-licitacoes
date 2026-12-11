import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { schema, sql, type NovaLicitacao } from '@radar/db';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { InfraService } from '../src/infra/infra.module.js';

/** Teste ponta a ponta da listagem: API real + PostgreSQL real com dados de exemplo. */
const { licitacao, itemLicitacao, documento, execucaoColeta } = schema;

const daqui = (dias: number) => new Date(Date.now() + dias * 86_400_000);

function linha(seq: number, extra: Partial<NovaLicitacao> = {}): NovaLicitacao {
  return {
    numeroControlePncp: `00000000000191-1-${String(seq).padStart(6, '0')}/2026`,
    orgaoCnpj: '00000000000191',
    orgaoNome: 'PREFEITURA DE TESTE',
    uf: 'SP',
    anoCompra: 2026,
    sequencialCompra: seq,
    modalidadeId: 6,
    modalidadeNome: 'Pregão - Eletrônico',
    objeto: `Objeto ${seq}`,
    valorEstimado: 1000,
    dataEncerramentoProposta: daqui(seq),
    dadosBrutos: {},
    ...extra,
  };
}

describe('Licitações (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const db = app.get(InfraService).db;
    await db.execute(
      sql`truncate ${licitacao}, ${itemLicitacao}, ${documento}, ${execucaoColeta} restart identity cascade`,
    );
    const [notebook] = await db
      .insert(licitacao)
      .values([
        linha(1, { objeto: 'Aquisição de NOTEBOOKS para escolas', valorEstimado: 500_000 }),
        linha(2, { uf: 'RJ', objeto: 'Serviço de limpeza', valorEstimado: 80_000 }),
        linha(3, { modalidadeId: 8, modalidadeNome: 'Dispensa', valorEstimado: 9_000 }),
        linha(4, { objeto: 'Licitação já encerrada', dataEncerramentoProposta: daqui(-1) }),
      ])
      .returning({ id: licitacao.id });
    await db.insert(itemLicitacao).values({
      licitacaoId: notebook!.id,
      numeroItem: 1,
      descricao: 'Notebook 16 GB',
      beneficio: 'Participação exclusiva para ME/EPP',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('lista só as abertas, ordenadas pelo encerramento mais próximo', async () => {
    const { body } = await request(app.getHttpServer()).get('/licitacoes').expect(200);
    expect(body.total).toBe(3);
    expect(body.itens.map((l: { objeto: string }) => l.objeto)).toEqual([
      'Aquisição de NOTEBOOKS para escolas',
      'Serviço de limpeza',
      'Objeto 3',
    ]);
    expect(body.itens[0]).not.toHaveProperty('dadosBrutos');
  });

  it('filtra por UF, modalidade, valor e busca sem diferenciar maiúsculas', async () => {
    const consultar = async (query: string) =>
      (await request(app.getHttpServer()).get(`/licitacoes?${query}`).expect(200)).body.total;

    expect(await consultar('uf=rj')).toBe(1);
    expect(await consultar('modalidade=8')).toBe(1);
    expect(await consultar('valorMin=50000&valorMax=100000')).toBe(1);
    expect(await consultar('busca=notebook')).toBe(1);
    expect(await consultar('busca=aquisicao')).toBe(1);
    expect(await consultar('busca=LIMPEZA')).toBe(1);
    expect(await consultar('busca=100%25')).toBe(0);
  });

  it('pagina os resultados', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/licitacoes?tamanho=2&pagina=2')
      .expect(200);
    expect(body).toMatchObject({ total: 3, pagina: 2, totalPaginas: 2 });
    expect(body.itens).toHaveLength(1);
  });

  it('responde 400 para filtros inválidos', async () => {
    const { body } = await request(app.getHttpServer()).get('/licitacoes?uf=XYZ').expect(400);
    expect(body.erros[0].campo).toBe('uf');
  });

  it('mostra o detalhe com itens e o link do PNCP, e 404 quando não existe', async () => {
    const { body } = await request(app.getHttpServer()).get('/licitacoes/1').expect(200);
    expect(body.itens[0].beneficio).toBe('Participação exclusiva para ME/EPP');
    expect(body.linkPncp).toBe('https://pncp.gov.br/app/editais/00000000000191/2026/1');
    await request(app.getHttpServer()).get('/licitacoes/999999').expect(404);
  });

  it('calcula as estatísticas das abertas', async () => {
    const { body } = await request(app.getHttpServer()).get('/estatisticas').expect(200);
    expect(body).toMatchObject({ abertas: 3, valorTotal: 589_000 });
    expect(body.porUf[0]).toEqual({ uf: 'SP', total: 2 });
  });
});
