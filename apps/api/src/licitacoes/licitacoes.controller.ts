import { Controller, Get, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { lerFiltros } from './filtros.js';
import { LicitacoesService } from './licitacoes.service.js';

@Controller()
export class LicitacoesController {
  constructor(private readonly licitacoes: LicitacoesService) {}

  /** Licitações abertas, com filtros e paginação. Ex.: /licitacoes?uf=SP&busca=notebook */
  @Get('licitacoes')
  listar(@Query() query: Record<string, unknown>) {
    return this.licitacoes.listar(lerFiltros(query));
  }

  @Get('licitacoes/:id')
  async detalhe(@Param('id', ParseIntPipe) id: number) {
    const resultado = await this.licitacoes.detalhe(id);
    if (!resultado) throw new NotFoundException('Licitação não encontrada');
    return resultado;
  }

  @Get('estatisticas')
  estatisticas() {
    return this.licitacoes.estatisticas();
  }
}
