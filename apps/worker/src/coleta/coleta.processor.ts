import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { QUEUES, type ColetaJob, type DetalheJob } from '../queues.js';
import { ColetaService, type ResultadoColeta } from './coleta.service.js';

/** Varredura das licitações abertas. Ao terminar, agenda o detalhamento das pendentes. */
@Processor(QUEUES.coleta, { concurrency: 1, lockDuration: 120_000 })
export class ColetaProcessor extends WorkerHost {
  private readonly logger = new Logger(ColetaProcessor.name);

  constructor(
    private readonly coleta: ColetaService,
    @InjectQueue(QUEUES.detalhes) private readonly detalhes: Queue<DetalheJob>,
  ) {
    super();
  }

  async process(job: Job<ColetaJob>): Promise<ResultadoColeta & { detalhesAgendados: number }> {
    const resultado = await this.coleta.coletarPropostasAbertas({
      limitePaginas: job.data.limitePaginas,
      aoAvancar: (pagina, total) => void job.updateProgress({ pagina, total }),
      aoGravarNovas: (ids) => this.agendarDetalhes(ids),
    });

    // Também as que mudaram no PNCP desde o último detalhamento.
    const pendentes = await this.coleta.pendentesDeDetalhe();
    await this.agendarDetalhes(pendentes);
    this.logger.log(`${pendentes.length} licitações na fila de detalhamento`);
    return { ...resultado, detalhesAgendados: pendentes.length };
  }

  private async agendarDetalhes(ids: number[]): Promise<void> {
    await this.detalhes.addBulk(
      ids.map((licitacaoId) => ({
        name: 'detalhar',
        data: { licitacaoId },
        // jobId fixo: se a licitação já está na fila, não entra de novo.
        opts: { jobId: `detalhe-${licitacaoId}` },
      })),
    );
  }
}
