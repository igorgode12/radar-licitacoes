import { Processor, WorkerHost } from '@nestjs/bullmq';
import { FILA_ANALISES, type AnaliseJob } from '@radar/shared';
import type { Job } from 'bullmq';
import { AnalisesService } from './analises.service.js';

/** Uma ficha por vez: cada uma é uma chamada paga ao LLM. */
@Processor(FILA_ANALISES, { concurrency: 1, lockDuration: 5 * 60_000 })
export class AnalisesProcessor extends WorkerHost {
  constructor(private readonly analises: AnalisesService) {
    super();
  }

  process(job: Job<AnaliseJob>) {
    return this.analises.gerarFicha(job.data.licitacaoId, (progresso) =>
      job.updateProgress(progresso),
    );
  }
}
