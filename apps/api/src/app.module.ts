import { Module } from '@nestjs/common';
import { configurarModelos, embeddingsLocais } from '@radar/ai';
import { loadEnv } from '@radar/shared';
import { EditaisController } from './editais/editais.controller.js';
import { EditaisService, EMBEDDINGS } from './editais/editais.service.js';
import { HealthController } from './health/health.controller.js';
import { InfraModule } from './infra/infra.module.js';
import { LicitacoesController } from './licitacoes/licitacoes.controller.js';
import { LicitacoesService } from './licitacoes/licitacoes.service.js';

@Module({
  imports: [InfraModule],
  controllers: [HealthController, LicitacoesController, EditaisController],
  providers: [
    LicitacoesService,
    EditaisService,
    // Modelo de embeddings local (gratuito); carregado só na primeira busca.
    {
      provide: EMBEDDINGS,
      useFactory: () => {
        configurarModelos(loadEnv().MODELOS_DIR);
        return embeddingsLocais;
      },
    },
  ],
})
export class AppModule {}
