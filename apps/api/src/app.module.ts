import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { InfraModule } from './infra/infra.module.js';
import { LicitacoesController } from './licitacoes/licitacoes.controller.js';
import { LicitacoesService } from './licitacoes/licitacoes.service.js';

@Module({
  imports: [InfraModule],
  controllers: [HealthController, LicitacoesController],
  providers: [LicitacoesService],
})
export class AppModule {}
