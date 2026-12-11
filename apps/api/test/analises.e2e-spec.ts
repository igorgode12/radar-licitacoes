import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  calcularCusto,
  DIMENSOES_EMBEDDING,
  type GeradorEmbeddings,
  type ModeloLinguagem,
  type Resposta,
} from '@radar/ai';
import { schema, sql } from '@radar/db';
import { FILA_ANALISES } from '@radar/shared';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { MODELO } from '../src/analises/analises.service.js';
import { AppModule } from '../src/app.module.js';
import { EMBEDDINGS } from '../src/editais/editais.service.js';
import { InfraService } from '../src/infra/infra.module.js';

/** Chat e ficha do edital (e2e): API e PostgreSQL reais, LLM falso. Nenhum custo. */
const { licitacao, documento, trecho, perguntaEdital } = schema;

const vetor = () => {
  const v = new Array<number>(DIMENSOES_EMBEDDING).fill(0);
  v[0] = 1;
  return v;
};
const embeddingsFalsos: GeradorEmbeddings = {
  passagens: async (t) => t.map(vetor),
  consulta: async () => vetor(),
};

describe('Ficha e chat do edital (e2e)', () => {
  let app: INestApplication<App>;
  let licitacaoId: number;
  let documentoId: number;
  let proximaResposta: Resposta;
  let trechosRecebidos: number;

  const modeloFalso: ModeloLinguagem = {
    gerarFicha: async () => {
      throw new Error('não usado aqui');
    },
    triar: async () => {
      throw new Error('não usado aqui');
    },
    responder: async (_pergunta, trechos) => {
      trechosRecebidos = trechos.length;
      return { resposta: proximaResposta, uso: calcularCusto(3_000, 200) };
    },
  };

  beforeAll(async () => {
    process.env.ANTHROPIC_API_KEY = 'chave-de-teste';
    process.env.IA_LIMITE_DIARIO_USD = '1';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMBEDDINGS)
      .useValue(embeddingsFalsos)
      .overrideProvider(MODELO)
      .useValue(modeloFalso)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(async () => {
    const db = app.get(InfraService).db;
    await db.execute(sql`truncate ${licitacao} restart identity cascade`);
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
        objeto: 'Aquisição de pneus',
        dadosBrutos: {},
      })
      .returning({ id: licitacao.id });
    licitacaoId = lic!.id;
    const [doc] = await db
      .insert(documento)
      .values({
        licitacaoId,
        sequencial: 1,
        tipoId: 2,
        titulo: 'Edital.pdf',
        url: 'https://pncp.gov.br/x/1',
        status: 'processado',
      })
      .returning({ id: documento.id });
    documentoId = doc!.id;
    await db.insert(trecho).values([
      {
        documentoId,
        licitacaoId,
        ordem: 0,
        pagina: 4,
        texto: 'Garantia mínima de 12 meses.',
        embedding: vetor(),
      },
      {
        documentoId,
        licitacaoId,
        ordem: 1,
        pagina: 9,
        texto: 'Pagamento em até 30 dias.',
        embedding: vetor(),
      },
    ]);
  });

  afterAll(async () => {
    const fila = new Queue(FILA_ANALISES, { connection: { url: process.env.REDIS_URL } });
    await fila.obliterate({ force: true });
    await fila.close();
    await app.close();
    delete process.env.ANTHROPIC_API_KEY;
  });

  it('responde com base nos trechos, cita a página e registra o custo', async () => {
    proximaResposta = {
      encontrou: true,
      resposta: 'A garantia é de 12 meses.',
      trechosUsados: [1, 1, 7],
    };

    const resposta = await request(app.getHttpServer())
      .post(`/licitacoes/${licitacaoId}/perguntas`)
      .send({ pergunta: 'Qual a garantia dos pneus?' })
      .expect(201);

    expect(trechosRecebidos).toBe(2);
    expect(resposta.body).toMatchObject({
      resposta: 'A garantia é de 12 meses.',
      encontrou: true,
      modelo: 'claude-haiku-5-5',
      custoUsd: 0.0004,
    });
    // Trecho repetido vira uma citação só; o número 7 (inexistente) é descartado.
    const garantia = await request(app.getHttpServer()).get(`/licitacoes/${licitacaoId}/perguntas`);
    expect(garantia.body).toHaveLength(1);
    expect(resposta.body.citacoes).toHaveLength(1);
    expect(resposta.body.citacoes[0]).toMatchObject({ documentoId, pagina: expect.any(Number) });
  });

  it('não mostra citações quando o edital não tem a resposta', async () => {
    proximaResposta = {
      encontrou: false,
      resposta: 'Não encontrei isso no edital.',
      trechosUsados: [1],
    };

    const resposta = await request(app.getHttpServer())
      .post(`/licitacoes/${licitacaoId}/perguntas`)
      .send({ pergunta: 'Qual o nome do prefeito?' })
      .expect(201);

    expect(resposta.body).toMatchObject({ encontrou: false, citacoes: [] });
  });

  it('para de chamar a IA quando o teto de gasto do dia é atingido', async () => {
    await app.get(InfraService).db.insert(perguntaEdital).values({
      licitacaoId,
      pergunta: 'x',
      resposta: 'y',
      encontrou: true,
      citacoes: [],
      modelo: 'claude-haiku-5-5',
      tokensEntrada: 1,
      tokensSaida: 1,
      custoUsd: 1.5,
    });
    trechosRecebidos = 0;

    const resposta = await request(app.getHttpServer())
      .post(`/licitacoes/${licitacaoId}/perguntas`)
      .send({ pergunta: 'Qual a garantia?' })
      .expect(429);
    expect(resposta.body.motivo).toBe('limite');
    expect(trechosRecebidos).toBe(0);
  });

  it('recusa pergunta vazia', async () => {
    await request(app.getHttpServer())
      .post(`/licitacoes/${licitacaoId}/perguntas`)
      .send({ pergunta: ' ' })
      .expect(400);
  });

  it('enfileira a ficha e mostra que está em andamento', async () => {
    const antes = await request(app.getHttpServer())
      .get(`/licitacoes/${licitacaoId}/ficha`)
      .expect(200);
    expect(antes.body).toMatchObject({ iaAtiva: true, emAndamento: false, analise: null });

    const depois = await request(app.getHttpServer())
      .post(`/licitacoes/${licitacaoId}/ficha`)
      .expect(202);
    expect(depois.body).toMatchObject({ emAndamento: true });
  });
});
