import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES, type HeartbeatJob } from './queues.js';

/** Processa a fila "sistema". Hoje: um batimento periódico que prova que o worker está vivo. */
@Processor(QUEUES.sistema)
export class SistemaProcessor extends WorkerHost {
  private readonly logger = new Logger(SistemaProcessor.name);

  /** Latência = quanto o job esperou além do horário agendado. */
  async process(job: Job<HeartbeatJob>): Promise<{ latenciaMs: number }> {
    const agendadoPara = job.timestamp + (job.opts.delay ?? 0);
    const latenciaMs = Math.max(0, Date.now() - agendadoPara);
    this.logger.log(`batimento recebido (latência ${latenciaMs} ms)`);
    return { latenciaMs };
  }
}
