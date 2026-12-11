import { Processor, WorkerHost } from '@nestjs/bullmq';
import { FILA_EDITAIS, type EditalJob } from '@radar/shared';
import type { Job } from 'bullmq';
import { EditaisService } from './editais.service.js';

/**
 * Lê um edital por vez: extrair texto e gerar embeddings usa bastante CPU.
 * O prazo do lock é longo porque editais grandes têm centenas de páginas.
 */
@Processor(FILA_EDITAIS, { concurrency: 1, lockDuration: 5 * 60_000 })
export class EditaisProcessor extends WorkerHost {
  constructor(private readonly editais: EditaisService) {
    super();
  }

  process(job: Job<EditalJob>) {
    return this.editais.lerEdital(job.data.licitacaoId);
  }
}
