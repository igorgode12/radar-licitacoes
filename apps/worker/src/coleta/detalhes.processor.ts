import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUES, type DetalheJob } from '../queues.js';
import { ColetaService } from './coleta.service.js';

/**
 * Detalha uma licitação por vez, no máximo 2 por segundo (cada uma faz 2 chamadas ao PNCP).
 * O limite protege o servidor público e evita bloqueios por excesso de requisições.
 */
@Processor(QUEUES.detalhes, { concurrency: 1, limiter: { max: 2, duration: 1000 } })
export class DetalhesProcessor extends WorkerHost {
  constructor(private readonly coleta: ColetaService) {
    super();
  }

  process(job: Job<DetalheJob>) {
    return this.coleta.detalhar(job.data.licitacaoId);
  }
}
