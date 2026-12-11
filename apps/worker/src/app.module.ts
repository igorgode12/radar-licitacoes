import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { FILA_ANALISES, FILA_EDITAIS, FILA_MATCH, loadEnv, type MatchJob } from '@radar/shared';
import type { Queue } from 'bullmq';
import { AnalisesProcessor } from './analises/analises.processor.js';
import { AnalisesService } from './analises/analises.service.js';
import { ColetaProcessor } from './coleta/coleta.processor.js';
import { ColetaService } from './coleta/coleta.service.js';
import { DetalhesProcessor } from './coleta/detalhes.processor.js';
import { EditaisProcessor } from './editais/editais.processor.js';
import { EditaisService } from './editais/editais.service.js';
import { InfraModule } from './infra.js';
import { MatchProcessor } from './match/match.processor.js';
import { MatchService } from './match/match.service.js';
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
      // Leitura de editais, pedida pela API. Concluída sai da fila: pode ser pedida de novo.
      { name: FILA_EDITAIS, defaultJobOptions: { removeOnComplete: true, attempts: 2 } },
      // Fichas pela IA: uma tentativa só (cada tentativa custa dinheiro).
      { name: FILA_ANALISES, defaultJobOptions: { removeOnComplete: true, attempts: 1 } },
      // Match empresa × licitação: uma tentativa (a triagem custa dinheiro).
      { name: FILA_MATCH, defaultJobOptions: { removeOnComplete: true, attempts: 1 } },
    ),
  ],
  providers: [
    SistemaProcessor,
    ColetaService,
    ColetaProcessor,
    DetalhesProcessor,
    EditaisService,
    EditaisProcessor,
    AnalisesService,
    AnalisesProcessor,
    MatchService,
    MatchProcessor,
  ],
})
export class AppModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(AppModule.name);

  constructor(
    @InjectQueue(QUEUES.sistema) private readonly sistema: Queue<HeartbeatJob>,
    @InjectQueue(QUEUES.coleta) private readonly coleta: Queue<ColetaJob>,
    @InjectQueue(FILA_MATCH) private readonly match: Queue<MatchJob>,
  ) {}

  /** Agendamentos idempotentes: reiniciar o worker não duplica nada. */
  async onApplicationBootstrap(): Promise<void> {
    await this.sistema.upsertJobScheduler(
      'heartbeat',
      { every: 60_000 },
      { name: 'heartbeat', data: { enviadoEm: new Date().toISOString() } },
    );

    // Indexa licitações novas e procura oportunidades para as empresas a cada 30 min.
    await this.match.upsertJobScheduler(
      'rodada-match',
      { every: 30 * 60_000 },
      { name: 'rodada', data: { tipo: 'rodada' } },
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
