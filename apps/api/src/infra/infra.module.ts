import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDb, pingDb, type Database } from '@radar/db';
import { loadEnv, type Env } from '@radar/shared';
import { Redis } from 'ioredis';

export const ENV = Symbol('ENV');

/** Conexões com a infraestrutura (PostgreSQL e Redis), compartilhadas pela API. */
@Injectable()
export class InfraService implements OnApplicationShutdown {
  private readonly database;
  private readonly redis: Redis;

  constructor(@Inject(ENV) env: Env) {
    this.database = createDb(env.DATABASE_URL);
    this.redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    // Falhas de conexão já aparecem no /health; evita o aviso "Unhandled error event".
    this.redis.on('error', () => undefined);
  }

  get db(): Database {
    return this.database.db;
  }

  pingDatabase(): Promise<boolean> {
    return pingDb(this.database.db);
  }

  async pingRedis(): Promise<boolean> {
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.database.close();
    this.redis.disconnect();
  }
}

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadEnv() }, InfraService],
  exports: [ENV, InfraService],
})
export class InfraModule {}
