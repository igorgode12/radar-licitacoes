/**
 * Analista de edital: o LLM lê o edital e preenche uma ficha estruturada
 * (prazos, documentos exigidos, riscos, nota), sempre com a página de origem.
 * O chat responde perguntas só com base nos trechos encontrados pela busca híbrida.
 *
 * Modelo: Claude Haiku 5.5, o mais barato (decisão do projeto: demonstração de portfólio).
 */
import { z } from 'zod';

export const MODELO_LLM = 'claude-haiku-5-5';

/** Preço por milhão de tokens (US$), para registrar o custo de cada chamada. */
/**
 * Preço por milhão de tokens (US$). Acima de 100 mil tokens de entrada numa chamada,
 * o Haiku 5.5 cobra a chamada inteira 5x mais caro; por isso o texto do edital é limitado.
 */
const PRECO_POR_MILHAO = { entrada: 0.1, saida: 0.5 };
const PRECO_ACIMA_DE_100K = { entrada: 0.5, saida: 2.5 };
export const LIMITE_TOKENS_PRECO_BAIXO = 100_000;

export interface Uso {
  tokensEntrada: number;
  tokensSaida: number;
  custoUsd: number;
}

export function calcularCusto(tokensEntrada: number, tokensSaida: number): Uso {
  const preco = tokensEntrada > LIMITE_TOKENS_PRECO_BAIXO ? PRECO_ACIMA_DE_100K : PRECO_POR_MILHAO;
  const custo = (tokensEntrada * preco.entrada + tokensSaida * preco.saida) / 1_000_000;
  return { tokensEntrada, tokensSaida, custoUsd: Number(custo.toFixed(6)) };
}

const pagina = z.number().int().describe('Página do documento onde a informação aparece');
const documento = z
  .string()
  .describe('Nome do documento de onde saiu a informação, exatamente como no marcador ===');
/** De onde saiu a informação: documento e página, para a tela abrir o PDF no lugar certo. */
const fonte = { documento, pagina };
const fonteOpcional = { documento: documento.nullable(), pagina: pagina.nullable() };

export const fichaSchema = z.object({
  resumo: z
    .string()
    .describe('O que está sendo comprado e por quem, em 2 ou 3 frases simples, sem juridiquês'),
  prazos: z
    .array(z.object({ evento: z.string(), quando: z.string(), ...fonte }))
    .describe('Datas e prazos importantes: propostas, impugnação, entrega, vigência, pagamento'),
  documentosExigidos: z
    .array(
      z.object({
        nome: z.string().describe('O documento exigido, ex.: "Certidão negativa de débitos"'),
        categoria: z.enum([
          'habilitacao_juridica',
          'regularidade_fiscal',
          'qualificacao_tecnica',
          'qualificacao_economica',
          'outros',
        ]),
        ...fonte,
      }),
    )
    .describe('Documentos que a empresa precisa apresentar para participar'),
  requisitosTecnicos: z
    .array(z.object({ requisito: z.string(), ...fonte }))
    .describe('Exigências técnicas do produto ou serviço'),
  beneficioMeEpp: z.object({
    existe: z.boolean(),
    detalhe: z.string(),
    ...fonteOpcional,
  }),
  garantia: z.object({
    exigida: z.boolean(),
    detalhe: z.string(),
    ...fonteOpcional,
  }),
  riscos: z
    .array(
      z.object({
        risco: z.string(),
        gravidade: z.enum(['baixa', 'media', 'alta']),
        ...fonte,
      }),
    )
    .describe(
      'Pontos que podem dar prejuízo ou desclassificação: multas, prazos curtos, exigências raras',
    ),
  nota: z
    .number()
    .int()
    .describe('De 0 a 10: quão acessível é esta licitação para uma pequena empresa do ramo'),
  justificativaNota: z.string(),
});

export type Ficha = z.infer<typeof fichaSchema>;

export const respostaSchema = z.object({
  encontrou: z
    .boolean()
    .describe('false quando os trechos não trazem a resposta; nesse caso diga que não encontrou'),
  resposta: z.string().describe('Resposta curta e direta em português, sem inventar'),
  trechosUsados: z.array(z.number().int()).describe('Números dos trechos que sustentam a resposta'),
});

export type Resposta = z.infer<typeof respostaSchema>;

export const SISTEMA_FICHA = `Você é um analista de licitações públicas brasileiras que ajuda pequenas empresas.
Você recebe o texto de um edital, separado por documento e página.
Preencha a ficha usando somente o que está no texto. Toda informação leva a página de onde saiu.
Se algo não aparece no edital, deixe a lista vazia ou diga "não informado no edital"; nunca invente.
Escreva em português simples, para quem não conhece o vocabulário de licitações.`;

export const SISTEMA_CHAT = `Você responde perguntas sobre um edital de licitação pública brasileira.
Use somente os trechos fornecidos. Cada trecho tem um número, o documento e a página.
Se os trechos não respondem à pergunta, marque encontrou=false e diga que não encontrou no edital.
Responda em português simples, em até 4 frases, e informe os números dos trechos usados.`;

export interface PaginaDocumento {
  documento: string;
  pagina: number;
  texto: string;
}

/**
 * Monta o texto do edital com marcadores de documento e página, para o modelo citar.
 * Corta em `limiteCaracteres` (o Haiku 5.5 tem preço 5x menor até 100 mil tokens de entrada)
 * e avisa se cortou: a ficha registra que a leitura foi parcial.
 */
export function montarTextoEdital(
  paginas: PaginaDocumento[],
  // Medido em editais reais: ~2,3 caracteres por token com os marcadores de página.
  // 210 mil caracteres ficam abaixo de 100 mil tokens, a faixa de preço baixo.
  limiteCaracteres = 210_000,
): { texto: string; parcial: boolean } {
  let texto = '';
  for (const p of paginas) {
    const bloco = `\n=== ${p.documento} | página ${p.pagina} ===\n${p.texto.trim()}\n`;
    if (texto.length + bloco.length > limiteCaracteres) return { texto, parcial: true };
    texto += bloco;
  }
  return { texto, parcial: false };
}

export interface TrechoParaChat {
  documento: string | null;
  pagina: number;
  texto: string;
}

export function montarTrechosChat(trechos: TrechoParaChat[]): string {
  return trechos
    .map(
      (t, i) =>
        `<trecho numero="${i + 1}" documento="${t.documento ?? 'Documento'}" pagina="${t.pagina}">\n${t.texto}\n</trecho>`,
    )
    .join('\n\n');
}

/** O que o resto do sistema precisa de um LLM. O real usa a API do Claude; os testes usam um falso. */
export interface ModeloLinguagem {
  gerarFicha(textoEdital: string): Promise<{ ficha: Ficha; uso: Uso }>;
  triar(
    empresa: import('./triagem.js').PerfilEmpresa,
    licitacoes: import('./triagem.js').LicitacaoParaTriagem[],
  ): Promise<{ triagem: import('./triagem.js').Triagem; uso: Uso }>;
  responder(pergunta: string, trechos: TrechoParaChat[]): Promise<{ resposta: Resposta; uso: Uso }>;
}

export class IaNaoConfigurada extends Error {
  constructor() {
    super(
      'IA desligada: defina ANTHROPIC_API_KEY no .env para gerar fichas e responder perguntas.',
    );
    this.name = 'IaNaoConfigurada';
  }
}

export class IaRecusou extends Error {
  constructor(motivo: string | null) {
    super(`O modelo recusou a tarefa${motivo ? `: ${motivo}` : ''}.`);
    this.name = 'IaRecusou';
  }
}
