import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { schema, sql } from '@radar/db';
import { FILA_MATCH } from '@radar/shared';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { InfraService } from '../src/infra/infra.module.js';

/** Cadastro de empresa e oportunidades (e2e): API, PostgreSQL e fila reais. */
const { licitacao, empresa, oportunidade } = schema;

const perfil = {
  nome: 'TecnoSul Informática',
  descricao: 'Revenda de notebooks, computadores e periféricos.',
  ufs: ['SC', 'PR'],
  valorMinimo: 10_000,
  valorMaximo: null,
  mePequena: true,
  documentos: ['regularidade_fiscal'],
};

describe('Empresas (e2e)', () => {
  let app: INestApplication<App>;
  let fila: Queue;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    fila = new Queue(FILA_MATCH, { connection: { url: process.env.REDIS_URL } });
  });

  beforeEach(async () => {
    await fila.obliterate({ force: true });
    await app
      .get(InfraService)
      .db.execute(sql`truncate ${licitacao}, ${empresa} restart identity cascade`);
  });

  afterAll(async () => {
    await fila.obliterate({ force: true });
    await fila.close();
    await app.close();
  });

  it('cadastra a empresa, devolve a chave e pede a busca de oportunidades', async () => {
    const criada = await request(app.getHttpServer()).post('/empresas').send(perfil).expect(201);
    expect(criada.body.chave).toMatch(/^[0-9a-f-]{36}$/);
    expect(await fila.getJobCounts('waiting')).toMatchObject({ waiting: 1 });

    const lida = await request(app.getHttpServer())
      .get(`/empresas/${criada.body.chave}`)
      .expect(200);
    expect(lida.body).toMatchObject({
      nome: 'TecnoSul Informática',
      ufs: ['SC', 'PR'],
      procurando: true,
      oportunidadesNovas: 0,
    });
    expect(lida.body).not.toHaveProperty('chave');
    expect(lida.body).not.toHaveProperty('embedding');
  });

  it('explica o que falta num cadastro inválido', async () => {
    const resposta = await request(app.getHttpServer())
      .post('/empresas')
      .send({ ...perfil, descricao: 'curta', ufs: ['XX'] })
      .expect(400);
    const campos = resposta.body.erros.map((e: { campo: string }) => e.campo);
    expect(campos).toEqual(expect.arrayContaining(['descricao', 'ufs.0']));
  });

  it('lista só o que combina, do melhor para o pior, e zera o sino', async () => {
    const { body } = await request(app.getHttpServer()).post('/empresas').send(perfil);
    const db = app.get(InfraService).db;
    const [e] = await db.select({ id: empresa.id }).from(empresa);
    const ids = [];
    for (const seq of [1, 2, 3]) {
      const [l] = await db
        .insert(licitacao)
        .values({
          numeroControlePncp: `00000000000191-1-00000${seq}/2026`,
          orgaoCnpj: '00000000000191',
          orgaoNome: 'PREFEITURA',
          anoCompra: 2026,
          sequencialCompra: seq,
          modalidadeId: 6,
          modalidadeNome: 'Pregão - Eletrônico',
          objeto: `Licitação ${seq}`,
          dadosBrutos: {},
        })
        .returning({ id: licitacao.id });
      ids.push(l!.id);
    }
    const base = {
      empresaId: e!.id,
      motivo: 'teste',
      modelo: 'claude-haiku-5-5',
      tokensEntrada: 1,
      tokensSaida: 1,
      custoUsd: 0,
    };
    await db.insert(oportunidade).values([
      { ...base, licitacaoId: ids[0]!, similaridade: 0.9, veredito: 'talvez' },
      { ...base, licitacaoId: ids[1]!, similaridade: 0.88, veredito: 'combina' },
      {
        ...base,
        licitacaoId: ids[2]!,
        similaridade: 0.95,
        veredito: 'nao_combina',
        vistaEm: new Date(),
      },
    ]);

    const lista = await request(app.getHttpServer())
      .get(`/empresas/${body.chave}/oportunidades`)
      .expect(200);
    expect(lista.body.map((o: { veredito: string }) => o.veredito)).toEqual(['combina', 'talvez']);
    expect(lista.body[0]).toMatchObject({ objeto: 'Licitação 2', nova: true });

    let lida = await request(app.getHttpServer()).get(`/empresas/${body.chave}`);
    expect(lida.body).toMatchObject({ oportunidadesNovas: 2, oportunidades: 2 });

    await request(app.getHttpServer())
      .post(`/empresas/${body.chave}/oportunidades/vistas`)
      .expect(200);
    lida = await request(app.getHttpServer()).get(`/empresas/${body.chave}`);
    expect(lida.body.oportunidadesNovas).toBe(0);
  });

  it('chave desconhecida ou mal formada responde 404', async () => {
    await request(app.getHttpServer())
      .get('/empresas/00000000-0000-4000-8000-000000000099')
      .expect(404);
    await request(app.getHttpServer()).get('/empresas/nao-e-uuid').expect(404);
  });
});
