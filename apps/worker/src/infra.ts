import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb } from '@radar/db';
import { ClientePncp } from '@radar/pncp';
import { loadEnv } from '@radar/shared';

export const DB = Symbol('DB');
const CONEXAO = Symbol('CONEXAO');

@Injectable()
class Encerramento implements OnApplicationShutdown {
  constructor(@Inject(CONEXAO) private readonly conexao: ReturnType<typeof createDb>) {}

  async onApplicationShutdown(): Promise<void> {
    await this.conexao.close();
  }
}

/** Banco e cliente do PNCP compartilhados pelo worker (um único cliente = um único ritmo). */
@Global()
@Module({
  providers: [
    { provide: CONEXAO, useFactory: () => createDb(loadEnv().DATABASE_URL, { max: 5 }) },
    { provide: DB, inject: [CONEXAO], useFactory: (c: ReturnType<typeof createDb>) => c.db },
    { provide: ClientePncp, useFactory: () => new ClientePncp() },
    Encerramento,
  ],
  exports: [DB, ClientePncp],
})
export class InfraModule {}
