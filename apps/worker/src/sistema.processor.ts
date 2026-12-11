import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES, type HeartbeatJob } from './queues.js';

/** Processa a fila "sistema". Hoje: um batimento periódico que prova que o worker está vivo. */
@Processor(QUEUES.sistema)
export class SistemaProcessor extends WorkerHost {
  private readonly logger = new Logger(SistemaProcessor.name);

  async process(job: Job<HeartbeatJob>): Promise<{ latenciaMs: number }> {
    const latenciaMs = Date.now() - new Date(job.data.enviadoEm).getTime();
    this.logger.log(`batimento recebido (latência ${latenciaMs} ms)`);
    return { latenciaMs };
  }
}
