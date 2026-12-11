import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { IaNaoConfigurada, IaRecusou } from '@radar/ai';
import { z } from 'zod';
import { AnalisesService, IaIndisponivel } from './analises.service.js';

const perguntaSchema = z.object({
  pergunta: z.string().trim().min(3, 'Escreva uma pergunta').max(500),
});

const STATUS_POR_MOTIVO = {
  desligada: HttpStatus.SERVICE_UNAVAILABLE,
  limite: HttpStatus.TOO_MANY_REQUESTS,
  sem_edital: HttpStatus.CONFLICT,
} as const;

@Controller()
export class AnalisesController {
  constructor(private readonly analises: AnalisesService) {}

  /** Fichas prontas mais recentes (vitrine da página inicial). */
  @Get('analises')
  recentes() {
    return this.analises.recentes();
  }

  /** Ficha do edital gerada pela IA (ou a situação da geração). */
  @Get('licitacoes/:id/ficha')
  async ficha(@Param('id', ParseIntPipe) id: number) {
    return encontrada(await this.analises.ficha(id));
  }

  @Post('licitacoes/:id/ficha')
  @HttpCode(202)
  async gerar(@Param('id', ParseIntPipe) id: number) {
    return encontrada(await traduzirErros(() => this.analises.solicitarFicha(id)));
  }

  @Get('licitacoes/:id/perguntas')
  perguntas(@Param('id', ParseIntPipe) id: number) {
    return this.analises.perguntas(id);
  }

  /** Chat do edital: { "pergunta": "Qual a garantia exigida?" } */
  @Post('licitacoes/:id/perguntas')
  async perguntar(@Param('id', ParseIntPipe) id: number, @Body() corpo: unknown) {
    const dados = perguntaSchema.safeParse(corpo);
    if (!dados.success) {
      throw new BadRequestException({
        message: 'Pergunta inválida',
        erros: dados.error.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
      });
    }
    return encontrada(await traduzirErros(() => this.analises.perguntar(id, dados.data.pergunta)));
  }
}

function encontrada<T>(resultado: T | null): T {
  if (!resultado) throw new NotFoundException('Licitação não encontrada');
  return resultado;
}

/** Erros da IA viram respostas HTTP claras para a tela mostrar. */
async function traduzirErros<T>(acao: () => Promise<T>): Promise<T> {
  try {
    return await acao();
  } catch (erro) {
    if (erro instanceof IaIndisponivel) {
      throw new HttpException(
        { message: erro.message, motivo: erro.motivo },
        STATUS_POR_MOTIVO[erro.motivo],
      );
    }
    if (erro instanceof IaNaoConfigurada) {
      throw new HttpException({ message: erro.message, motivo: 'desligada' }, 503);
    }
    if (erro instanceof IaRecusou) {
      throw new HttpException({ message: erro.message, motivo: 'recusou' }, 422);
    }
    throw erro;
  }
}
