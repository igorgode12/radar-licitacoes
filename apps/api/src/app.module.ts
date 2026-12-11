import { Module } from '@nestjs/common';
import { configurarModelos, criarModelo, embeddingsLocais } from '@radar/ai';
import { loadEnv } from '@radar/shared';
import { AnalisesController } from './analises/analises.controller.js';
import { AnalisesService, MODELO } from './analises/analises.service.js';
import { EmpresasController } from './empresas/empresas.controller.js';
import { EmpresasService } from './empresas/empresas.service.js';
import { EditaisController } from './editais/editais.controller.js';
import { EditaisService, EMBEDDINGS } from './editais/editais.service.js';
import { HealthController } from './health/health.controller.js';
import { InfraModule } from './infra/infra.module.js';
import { LicitacoesController } from './licitacoes/licitacoes.controller.js';
import { LicitacoesService } from './licitacoes/licitacoes.service.js';

@Module({
  imports: [InfraModule],
  controllers: [
    HealthController,
    LicitacoesController,
    EditaisController,
    AnalisesController,
    EmpresasController,
  ],
  providers: [
    LicitacoesService,
    EditaisService,
    AnalisesService,
    EmpresasService,
    // Modelo de embeddings local (gratuito); carregado só na primeira busca.
    {
      provide: EMBEDDINGS,
      useFactory: () => {
        configurarModelos(loadEnv().MODELOS_DIR);
        return embeddingsLocais;
      },
    },
    // LLM (Claude Haiku 5.5). Sem ANTHROPIC_API_KEY, responde "IA desligada".
    { provide: MODELO, useFactory: () => criarModelo(loadEnv().ANTHROPIC_API_KEY) },
  ],
})
export class AppModule {}
