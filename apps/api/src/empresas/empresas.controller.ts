import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import { EmpresasService, perfilSchema } from './empresas.service.js';

const chaveSchema = z.uuid();

@Controller('empresas')
export class EmpresasController {
  constructor(private readonly empresas: EmpresasService) {}

  /** Cadastro: devolve a chave que o navegador guarda para voltar ao perfil. */
  @Post()
  criar(@Body() corpo: unknown) {
    return this.empresas.criar(validar(corpo));
  }

  @Get(':chave')
  async obter(@Param('chave') chave: string) {
    return encontrada(await this.empresas.obter(validarChave(chave)));
  }

  @Put(':chave')
  async atualizar(@Param('chave') chave: string, @Body() corpo: unknown) {
    return encontrada(await this.empresas.atualizar(validarChave(chave), validar(corpo)));
  }

  @Get(':chave/oportunidades')
  async oportunidades(@Param('chave') chave: string) {
    return encontrada(await this.empresas.oportunidades(validarChave(chave)));
  }

  @Post(':chave/oportunidades/vistas')
  @HttpCode(200)
  async marcarVistas(@Param('chave') chave: string) {
    return encontrada(await this.empresas.marcarVistas(validarChave(chave)));
  }
}

function validar(corpo: unknown) {
  const dados = perfilSchema.safeParse(corpo);
  if (!dados.success) {
    throw new BadRequestException({
      message: 'Perfil inválido',
      erros: dados.error.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
    });
  }
  return dados.data;
}

/** Chave fora do formato não chega ao banco: responde como "não encontrada". */
function validarChave(chave: string) {
  if (!chaveSchema.safeParse(chave).success) throw new NotFoundException('Empresa não encontrada');
  return chave;
}

function encontrada<T>(resultado: T | null): T {
  if (!resultado) throw new NotFoundException('Empresa não encontrada');
  return resultado;
}
