import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { configurarModelos, criarModelo, embeddingsLocais } from '@radar/ai';
import { createDb } from '@radar/db';
import { ClientePncp } from '@radar/pncp';
import { loadEnv } from '@radar/shared';

export const DB = Symbol('DB');
/** Gerador de embeddings: o modelo local por padrão; nos testes, um falso e rápido. */
export const EMBEDDINGS = Symbol('EMBEDDINGS');
export const ARQUIVOS_DIR = Symbol('ARQUIVOS_DIR');
/** LLM (Claude Haiku 5.5) e o teto de gasto diário com ele. */
export const MODELO = Symbol('MODELO');
export const LIMITE_DIARIO_USD = Symbol('LIMITE_DIARIO_USD');
const CONEXAO = Symbol('CONEXAO');

@Injectable()
class Encerramento implements OnApplicationShutdown {
  constructor(@Inject(CONEXAO) private readonly conexao: ReturnType<typeof createDb>) {}

  async onApplicationShutdown(): Promise<void> {
    await this.conexao.close();
  }
}

/** Banco, cliente do PNCP, embeddings e pasta de arquivos compartilhados pelo worker (um único cliente = um único ritmo). */
@Global()
@Module({
  providers: [
    { provide: CONEXAO, useFactory: () => createDb(loadEnv().DATABASE_URL, { max: 5 }) },
    { provide: DB, inject: [CONEXAO], useFactory: (c: ReturnType<typeof createDb>) => c.db },
    { provide: ClientePncp, useFactory: () => new ClientePncp() },
    {
      provide: EMBEDDINGS,
      useFactory: () => {
        configurarModelos(loadEnv().MODELOS_DIR);
        return embeddingsLocais;
      },
    },
    { provide: ARQUIVOS_DIR, useFactory: () => loadEnv().ARQUIVOS_DIR },
    { provide: MODELO, useFactory: () => criarModelo(loadEnv().ANTHROPIC_API_KEY) },
    { provide: LIMITE_DIARIO_USD, useFactory: () => loadEnv().IA_LIMITE_DIARIO_USD },
    Encerramento,
  ],
  exports: [DB, ClientePncp, EMBEDDINGS, ARQUIVOS_DIR, MODELO, LIMITE_DIARIO_USD],
})
export class InfraModule {}
