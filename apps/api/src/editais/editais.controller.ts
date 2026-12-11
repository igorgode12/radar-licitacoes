import { createReadStream } from 'node:fs';
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { z } from 'zod';
import { EditaisService } from './editais.service.js';

const buscaSchema = z.object({
  q: z.string().trim().min(2, 'Escreva pelo menos 2 caracteres').max(300),
  limite: z.coerce.number().int().min(1).max(20).default(6),
});

@Controller()
export class EditaisController {
  constructor(private readonly editais: EditaisService) {}

  /** Situação da leitura do edital de uma licitação. */
  @Get('licitacoes/:id/edital')
  async situacao(@Param('id', ParseIntPipe) id: number) {
    return this.encontrada(await this.editais.situacao(id));
  }

  /** Pede a leitura do edital (o worker baixa, extrai e indexa). */
  @Post('licitacoes/:id/edital')
  @HttpCode(202)
  async solicitar(@Param('id', ParseIntPipe) id: number) {
    return this.encontrada(await this.editais.solicitarLeitura(id));
  }

  /** Busca híbrida dentro do edital. Ex.: /licitacoes/1/edital/busca?q=atestado de capacidade */
  @Get('licitacoes/:id/edital/busca')
  async buscar(@Param('id', ParseIntPipe) id: number, @Query() query: Record<string, unknown>) {
    const filtros = buscaSchema.safeParse(query);
    if (!filtros.success) {
      throw new BadRequestException({
        message: 'Busca inválida',
        erros: filtros.error.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
      });
    }
    const resultados = await this.editais.buscar(id, filtros.data.q, filtros.data.limite);
    return { pergunta: filtros.data.q, resultados };
  }

  /** O PDF do documento, para abrir no navegador (inclusive numa página: #page=12). */
  @Get('documentos/:id/pdf')
  async pdf(@Param('id', ParseIntPipe) id: number) {
    const arquivo = await this.editais.caminhoDoPdf(id);
    if (!arquivo) throw new NotFoundException('PDF não disponível: o documento ainda não foi lido');
    const nome = (arquivo.titulo ?? `documento-${id}`).replace(/[^\w.\- ]+/g, '_');
    return new StreamableFile(createReadStream(arquivo.caminho), {
      type: 'application/pdf',
      disposition: `inline; filename="${nome.endsWith('.pdf') ? nome : `${nome}.pdf`}"`,
    });
  }

  private encontrada<T>(resultado: T | null): T {
    if (!resultado) throw new NotFoundException('Licitação não encontrada');
    return resultado;
  }
}
