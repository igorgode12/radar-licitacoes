/**
 * Match entre empresa e licitação, em duas etapas:
 * 1. filtro gratuito: embeddings locais comparam "o que a empresa vende" com objeto + itens;
 * 2. triagem: o LLM lê só as mais parecidas e decide se combina, explicando o porquê.
 */
import { z } from 'zod';

/** Texto que representa a licitação no índice de significado. */
export function textoDaLicitacao(
  objeto: string,
  itens: { descricao: string }[],
  limite = 1500,
): string {
  const partes = [objeto.replace(/\s+/g, ' ').trim()];
  if (itens.length > 0) {
    partes.push(
      'Itens: ' +
        itens
          .slice(0, 15)
          .map((i) => i.descricao.replace(/\s+/g, ' ').trim().slice(0, 160))
          .join('; '),
    );
  }
  return partes.join('. ').slice(0, limite);
}

export interface PerfilEmpresa {
  nome: string;
  descricao: string;
  mePequena: boolean;
}

export interface LicitacaoParaTriagem {
  objeto: string;
  orgao: string;
  local: string;
  valorEstimado: number | null;
  itens: { numero: number; descricao: string; exclusivaMeEpp: boolean }[];
}

export const triagemSchema = z.object({
  avaliacoes: z.array(
    z.object({
      numero: z.number().int().describe('Número da licitação na lista'),
      veredito: z
        .enum(['combina', 'talvez', 'nao_combina'])
        .describe(
          'combina: a empresa fornece o principal do que é pedido; talvez: fornece parte dos itens ou é algo próximo; nao_combina: outro ramo',
        ),
      motivo: z
        .string()
        .describe('Uma frase simples dizendo por que combina ou não, citando o que é pedido'),
      itens: z
        .array(z.number().int())
        .describe(
          'Números dos itens que a empresa poderia fornecer (vazio se nenhum ou sem itens)',
        ),
    }),
  ),
});

export type Triagem = z.infer<typeof triagemSchema>;

export const SISTEMA_TRIAGEM = `Você ajuda pequenas empresas a encontrar licitações públicas brasileiras que valem a pena.
Você recebe o perfil de uma empresa e uma lista numerada de licitações (objeto e itens).
Para cada licitação, decida se a empresa consegue fornecer o que está sendo comprado.
Seja rigoroso: palavras parecidas não bastam; o produto ou serviço precisa ser do ramo da empresa.
Se a empresa não é micro ou pequena empresa, itens exclusivos para ME/EPP não servem para ela.
Avalie todas as licitações da lista, na mesma ordem.`;

const reais = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export function montarTriagem(empresa: PerfilEmpresa, licitacoes: LicitacaoParaTriagem[]): string {
  const perfil = `<empresa nome="${empresa.nome}" porte="${empresa.mePequena ? 'micro ou pequena empresa (ME/EPP)' : 'média ou grande'}">\n${empresa.descricao.trim()}\n</empresa>`;
  const lista = licitacoes
    .map((l, i) => {
      const cabecalho = `<licitacao numero="${i + 1}" orgao="${l.orgao}" local="${l.local}"${l.valorEstimado ? ` valor="${reais(l.valorEstimado)}"` : ''}>`;
      const itens = l.itens
        .slice(0, 12)
        .map(
          (it) =>
            `  item ${it.numero}${it.exclusivaMeEpp ? ' (exclusivo ME/EPP)' : ''}: ${it.descricao.replace(/\s+/g, ' ').slice(0, 200)}`,
        )
        .join('\n');
      return `${cabecalho}\nObjeto: ${l.objeto.replace(/\s+/g, ' ').slice(0, 600)}\n${itens}\n</licitacao>`;
    })
    .join('\n\n');
  return `${perfil}\n\n${lista}\n\nAvalie cada licitação para esta empresa.`;
}
