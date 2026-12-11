import { Processor, WorkerHost } from '@nestjs/bullmq';
import { FILA_MATCH, type MatchJob } from '@radar/shared';
import type { Job } from 'bullmq';
import { MatchService } from './match.service.js';

/** Um match por vez: a triagem chama o LLM (pago) e os embeddings usam bastante CPU. */
@Processor(FILA_MATCH, { concurrency: 1, lockDuration: 10 * 60_000 })
export class MatchProcessor extends WorkerHost {
  constructor(private readonly match: MatchService) {
    super();
  }

  process(job: Job<MatchJob>) {
    return job.data.tipo === 'empresa'
      ? this.match.compararEmpresa(job.data.empresaId)
      : this.match.rodada();
  }
}
