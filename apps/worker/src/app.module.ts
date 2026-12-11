import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Module, type OnApplicationBootstrap } from '@nestjs/common';
import { loadEnv } from '@radar/shared';
import type { Queue } from 'bullmq';
import { QUEUES, type HeartbeatJob } from './queues.js';
import { SistemaProcessor } from './sistema.processor.js';

const env = loadEnv();

@Module({
  imports: [
    BullModule.forRoot({ connection: { url: env.REDIS_URL } }),
    BullModule.registerQueue({ name: QUEUES.sistema }),
  ],
  providers: [SistemaProcessor],
})
export class AppModule implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUES.sistema) private readonly sistema: Queue<HeartbeatJob>) {}

  /** Agenda um batimento a cada minuto (idempotente: reiniciar o worker não duplica). */
  async onApplicationBootstrap(): Promise<void> {
    await this.sistema.upsertJobScheduler(
      'heartbeat',
      { every: 60_000 },
      { name: 'heartbeat', data: { enviadoEm: new Date().toISOString() } },
    );
  }
}
