import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const vazioParaUndefined = (valor: unknown) => (valor === '' ? undefined : valor);
const opcional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(vazioParaUndefined, schema.optional());

/** Filtros aceitos em GET /licitacoes (todos opcionais, vindos da query string). */
export const filtrosSchema = z
  .object({
    busca: opcional(z.string().trim().min(2).max(200)),
    uf: opcional(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, 'UF deve ter 2 letras'),
    ),
    modalidade: opcional(z.coerce.number().int().min(1).max(99)),
    valorMin: opcional(z.coerce.number().min(0)),
    valorMax: opcional(z.coerce.number().min(0)),
    /** Só licitações com encerramento até esta data (AAAA-MM-DD). */
    encerraAte: opcional(z.iso.date()),
    ordem: opcional(z.enum(['encerramento', 'valor', 'recentes'])).default('encerramento'),
    pagina: opcional(z.coerce.number().int().min(1).max(10_000)).default(1),
    tamanho: opcional(z.coerce.number().int().min(1).max(100)).default(20),
  })
  .refine((f) => f.valorMin === undefined || f.valorMax === undefined || f.valorMin <= f.valorMax, {
    message: 'valorMin não pode ser maior que valorMax',
    path: ['valorMin'],
  });

export type Filtros = z.infer<typeof filtrosSchema>;

/** Valida a query; em caso de erro responde 400 listando cada campo inválido. */
export function lerFiltros(query: unknown): Filtros {
  const resultado = filtrosSchema.safeParse(query);
  if (!resultado.success) {
    throw new BadRequestException({
      message: 'Filtros inválidos',
      erros: resultado.error.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
    });
  }
  return resultado.data;
}
