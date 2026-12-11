import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { criarPdfDeTeste, DIMENSOES_EMBEDDING, type GeradorEmbeddings } from '@radar/ai';
import { schema, sql } from '@radar/db';
import { FILA_EDITAIS, idJobEdital } from '@radar/shared';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { EMBEDDINGS } from '../src/editais/editais.service.js';
import { InfraService } from '../src/infra/infra.module.js';

/**
 * Busca no edital (e2e): API real + PostgreSQL real com trechos já indexados.
 * Os embeddings são falsos e controlados: cada trecho tem um "tema" (um eixo do vetor),
 * e a pergunta aponta para um tema. Assim dá para testar a busca por significado
 * sem baixar o modelo.
 */
const { licitacao, documento, trecho } = schema;

const TEMAS = ['habilitacao', 'prazo', 'pagamento'] as const;
function vetorDoTema(tema: (typeof TEMAS)[number]): number[] {
  const v = new Array<number>(DIMENSOES_EMBEDDING).fill(0);
  v[TEMAS.indexOf(tema)] = 1;
  return v;
}

const embeddingsFalsos: GeradorEmbeddings = {
  passagens: async () => [],
  // "Quando recebo?" não tem nenhuma palavra do trecho, mas o significado é pagamento.
  consulta: async (texto) =>
    vetorDoTema(
      /receb|pag/i.test(texto)
        ? 'pagamento'
        : /entreg|prazo/i.test(texto)
          ? 'prazo'
          : 'habilitacao',
    ),
};

describe('Edital (e2e)', () => {
  let app: INestApplication<App>;
  let pasta: string;
  let licitacaoId: number;
  let documentoId: number;

  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), 'radar-api-arquivos-'));
    process.env.ARQUIVOS_DIR = pasta;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMBEDDINGS)
      .useValue(embeddingsFalsos)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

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
        objeto: 'Aquisição de notebooks',
        dadosBrutos: {},
      })
      .returning({ id: licitacao.id });
    licitacaoId = lic!.id;

    const pdf = criarPdfDeTeste(['Edital de teste']);
    await writeFile(join(pasta, 'abc123.pdf'), pdf);
    const [doc] = await db
      .insert(documento)
      .values({
        licitacaoId,
        sequencial: 1,
        tipoId: 2,
        tipoNome: 'Edital',
        titulo: 'Edital.pdf',
        url: 'https://pncp.gov.br/x/1',
        status: 'processado',
        hash: 'abc123',
        paginas: 3,
      })
      .returning({ id: documento.id });
    documentoId = doc!.id;

    const t = (ordem: number, pagina: number, texto: string, tema: (typeof TEMAS)[number]) => ({
      documentoId,
      licitacaoId,
      ordem,
      pagina,
      texto,
      embedding: vetorDoTema(tema),
    });
    await db
      .insert(trecho)
      .values([
        t(0, 1, 'A licitante deverá apresentar atestado de capacidade técnica.', 'habilitacao'),
        t(1, 2, 'O prazo de entrega dos equipamentos é de 30 dias corridos.', 'prazo'),
        t(2, 3, 'A liquidação da despesa ocorrerá em até 10 dias após o aceite.', 'pagamento'),
      ]);
  });

  afterAll(async () => {
    const fila = new Queue(FILA_EDITAIS, { connection: { url: process.env.REDIS_URL } });
    await fila.obliterate({ force: true });
    await fila.close();
    await app.close();
    await rm(pasta, { recursive: true, force: true });
  });

  it('busca por palavras, com radicais e sem acentos', async () => {
    const resposta = await request(app.getHttpServer())
      .get(`/licitacoes/${licitacaoId}/edital/busca`)
      .query({ q: 'atestados tecnicos', limite: 1 })
      .expect(200);

    expect(resposta.body.resultados).toEqual([
      expect.objectContaining({
        pagina: 1,
        documento: 'Edital.pdf',
        encontradoPor: ['palavras', 'significado'],
      }),
    ]);
  });

  it('busca por significado quando nenhuma palavra coincide', async () => {
    const resposta = await request(app.getHttpServer())
      .get(`/licitacoes/${licitacaoId}/edital/busca`)
      .query({ q: 'quando eu recebo?' })
      .expect(200);

    expect(resposta.body.resultados[0]).toMatchObject({
      pagina: 3,
      encontradoPor: ['significado'],
    });
  });

  it('recusa busca vazia', async () => {
    const resposta = await request(app.getHttpServer())
      .get(`/licitacoes/${licitacaoId}/edital/busca`)
      .query({ q: ' ' })
      .expect(400);
    expect(resposta.body.erros[0].campo).toBe('q');
  });

  it('enfileira a leitura uma única vez e mostra a situação', async () => {
    await request(app.getHttpServer()).post(`/licitacoes/${licitacaoId}/edital`).expect(202);
    const resposta = await request(app.getHttpServer())
      .post(`/licitacoes/${licitacaoId}/edital`)
      .expect(202);

    expect(resposta.body).toMatchObject({
      emAndamento: true,
      trechos: 3,
      documentos: [expect.objectContaining({ id: documentoId, status: 'processado', paginas: 3 })],
    });
    const fila = new Queue(FILA_EDITAIS, { connection: { url: process.env.REDIS_URL } });
    expect(await fila.getJobCounts('waiting')).toEqual({ waiting: 1 });
    expect(await fila.getJobState(idJobEdital(licitacaoId))).toBe('waiting');
    await fila.close();
  });

  it('devolve 404 para licitação inexistente', async () => {
    await request(app.getHttpServer()).post('/licitacoes/999999/edital').expect(404);
    await request(app.getHttpServer()).get('/licitacoes/999999/edital').expect(404);
  });

  it('serve o PDF lido para abrir no navegador', async () => {
    const resposta = await request(app.getHttpServer())
      .get(`/documentos/${documentoId}/pdf`)
      .expect(200);
    expect(resposta.headers['content-type']).toBe('application/pdf');
    expect(resposta.headers['content-disposition']).toBe('inline; filename="Edital.pdf"');
    await request(app.getHttpServer()).get('/documentos/999999/pdf').expect(404);
  });
});
