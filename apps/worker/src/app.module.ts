import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { loadEnv } from '@radar/shared';
import type { Queue } from 'bullmq';
import { ColetaProcessor } from './coleta/coleta.processor.js';
import { ColetaService } from './coleta/coleta.service.js';
import { DetalhesProcessor } from './coleta/detalhes.processor.js';
import { InfraModule } from './infra.js';
import { QUEUES, type ColetaJob, type HeartbeatJob } from './queues.js';
import { SistemaProcessor } from './sistema.processor.js';

const env = loadEnv();

@Module({
  imports: [
    InfraModule,
    BullModule.forRoot({
      connection: { url: env.REDIS_URL },
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: { age: 24 * 3600, count: 1000 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    }),
    BullModule.registerQueue(
      { name: QUEUES.sistema },
      { name: QUEUES.coleta },
      // Detalhes concluídos saem da fila na hora, para a mesma licitação poder voltar quando mudar.
      { name: QUEUES.detalhes, defaultJobOptions: { removeOnComplete: true, attempts: 3 } },
    ),
  ],
  providers: [SistemaProcessor, ColetaService, ColetaProcessor, DetalhesProcessor],
})
export class AppModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(AppModule.name);

  constructor(
    @InjectQueue(QUEUES.sistema) private readonly sistema: Queue<HeartbeatJob>,
    @InjectQueue(QUEUES.coleta) private readonly coleta: Queue<ColetaJob>,
  ) {}

  /** Agendamentos idempotentes: reiniciar o worker não duplica nada. */
  async onApplicationBootstrap(): Promise<void> {
    await this.sistema.upsertJobScheduler(
      'heartbeat',
      { every: 60_000 },
      { name: 'heartbeat', data: { enviadoEm: new Date().toISOString() } },
    );

    if (!env.COLETA_ATIVA) {
      await this.coleta.removeJobScheduler('propostas-abertas');
      this.logger.warn('coleta agendada desativada (COLETA_ATIVA=false)');
      return;
    }
    // A primeira execução acontece logo ao subir; depois, a cada N horas.
    await this.coleta.upsertJobScheduler(
      'propostas-abertas',
      { every: env.COLETA_INTERVALO_HORAS * 3600_000 },
      { name: 'propostas-abertas', data: {} },
    );
    this.logger.log(`coleta agendada a cada ${env.COLETA_INTERVALO_HORAS} h`);
  }
}
