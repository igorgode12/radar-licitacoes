import { cacheLife } from 'next/cache';

/** Endereço da API (lido só no servidor). */
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

export interface LicitacaoResumo {
  id: number;
  numeroControlePncp: string;
  objeto: string;
  orgaoNome: string;
  uf: string | null;
  municipio: string | null;
  modalidadeId: number;
  modalidadeNome: string;
  valorEstimado: number | null;
  srp: boolean;
  dataPublicacao: string | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta: string | null;
}

export interface PaginaLicitacoes {
  itens: LicitacaoResumo[];
  total: number;
  pagina: number;
  tamanho: number;
  totalPaginas: number;
}

export interface LicitacaoDetalhe extends LicitacaoResumo {
  orgaoCnpj: string;
  unidadeNome: string | null;
  numeroCompra: string | null;
  anoCompra: number;
  modoDisputa: string | null;
  situacao: string | null;
  informacaoComplementar: string | null;
  linkOrigem: string | null;
  linkPncp: string;
  detalhadoEm: string | null;
  itens: {
    numeroItem: number;
    descricao: string;
    quantidade: number | null;
    unidadeMedida: string | null;
    valorUnitarioEstimado: number | null;
    valorTotal: number | null;
    materialOuServico: string | null;
    beneficio: string | null;
  }[];
  documentos: { sequencial: number; titulo: string; tipoNome: string | null; url: string }[];
}

export type StatusDocumento =
  | 'pendente'
  | 'lendo'
  | 'processado'
  | 'sem_texto'
  | 'nao_suportado'
  | 'duplicado'
  | 'ignorado'
  | 'falhou';

export interface SituacaoEdital {
  licitacaoId: number;
  emAndamento: boolean;
  trechos: number;
  documentos: {
    id: number;
    titulo: string | null;
    tipoNome: string | null;
    /** Endereço original no PNCP (download). */
    url: string;
    status: StatusDocumento;
    paginas: number | null;
    erro: string | null;
  }[];
}

export interface ResultadoBusca {
  trechoId: number;
  documentoId: number;
  documento: string | null;
  pagina: number;
  texto: string;
  pontuacao: number;
  encontradoPor: ('palavras' | 'significado')[];
}

export interface Estatisticas {
  abertas: number;
  valorTotal: number;
  porUf: { uf: string | null; total: number }[];
  porModalidade: { id: number; nome: string; total: number }[];
  ultimaColeta: { finalizadaEm: string; registros: number } | null;
}

export class ErroApi extends Error {
  constructor(readonly status: number) {
    super(`A API respondeu ${status}`);
  }
}

export async function obter<T>(caminho: string, init?: RequestInit): Promise<T> {
  const resposta = await fetch(`${API_URL}${caminho}`, init);
  if (!resposta.ok) throw new ErroApi(resposta.status);
  return (await resposta.json()) as T;
}

/** A coleta roda a cada 12 h, então alguns minutos de cache não deixam nada desatualizado. */
export async function buscarLicitacoes(query: string): Promise<PaginaLicitacoes> {
  'use cache';
  cacheLife('minutes');
  return obter(`/licitacoes?${query}`);
}

export async function buscarLicitacao(id: string): Promise<LicitacaoDetalhe | null> {
  'use cache';
  cacheLife('minutes');
  try {
    return await obter(`/licitacoes/${encodeURIComponent(id)}`);
  } catch (erro) {
    if (erro instanceof ErroApi && (erro.status === 404 || erro.status === 400)) return null;
    throw erro;
  }
}

export async function buscarEstatisticas(): Promise<Estatisticas> {
  'use cache';
  cacheLife('minutes');
  return obter('/estatisticas');
}

/** Sem cache: a situação muda enquanto o worker lê o edital. */
export function buscarSituacaoEdital(id: string): Promise<SituacaoEdital> {
  return obter(`/licitacoes/${encodeURIComponent(id)}/edital`);
}

export function solicitarLeituraEdital(id: string): Promise<SituacaoEdital> {
  return obter(`/licitacoes/${encodeURIComponent(id)}/edital`, { method: 'POST' });
}

export async function buscarNoEdital(id: string, pergunta: string): Promise<ResultadoBusca[]> {
  const query = new URLSearchParams({ q: pergunta, limite: '6' });
  const { resultados } = await obter<{ resultados: ResultadoBusca[] }>(
    `/licitacoes/${encodeURIComponent(id)}/edital/busca?${query}`,
  );
  return resultados;
}

/** O PDF vem da API; o navegador o recebe por esta rota do próprio site. */
export function urlPdfNaApi(documentoId: string): string {
  return `${API_URL}/documentos/${encodeURIComponent(documentoId)}/pdf`;
}

/** Ficha do edital preenchida pela IA (espelha o esquema em @radar/ai). */
export interface FonteFicha {
  documento: string | null;
  pagina: number | null;
}

export interface Ficha {
  resumo: string;
  prazos: ({ evento: string; quando: string } & FonteFicha)[];
  documentosExigidos: ({
    nome: string;
    categoria:
      | 'habilitacao_juridica'
      | 'regularidade_fiscal'
      | 'qualificacao_tecnica'
      | 'qualificacao_economica'
      | 'outros';
  } & FonteFicha)[];
  requisitosTecnicos: ({ requisito: string } & FonteFicha)[];
  beneficioMeEpp: { existe: boolean; detalhe: string } & FonteFicha;
  garantia: { exigida: boolean; detalhe: string } & FonteFicha;
  riscos: ({ risco: string; gravidade: 'baixa' | 'media' | 'alta' } & FonteFicha)[];
  nota: number;
  justificativaNota: string;
}

export interface ProgressoFicha {
  etapa: 'na_fila' | 'lendo_edital' | 'preparando' | 'analisando';
  paginas?: number;
  desde: string;
}

export interface SituacaoFicha {
  iaAtiva: boolean;
  emAndamento: boolean;
  progresso: ProgressoFicha | null;
  erro: string | null;
  analise: {
    ficha: Ficha;
    nota: number;
    textoParcial: boolean;
    modelo: string;
    tokensEntrada: number;
    tokensSaida: number;
    custoUsd: number;
    criadoEm: string;
  } | null;
}

export interface PerguntaRespondida {
  id: number;
  pergunta: string;
  resposta: string;
  encontrou: boolean;
  citacoes: { documentoId: number; documento: string | null; pagina: number }[];
  custoUsd: number;
  criadoEm: string;
}

export function buscarFicha(id: string): Promise<SituacaoFicha> {
  return obter(`/licitacoes/${encodeURIComponent(id)}/ficha`);
}

export function buscarPerguntas(id: string): Promise<PerguntaRespondida[]> {
  return obter(`/licitacoes/${encodeURIComponent(id)}/perguntas`);
}

/** Pedidos à IA devolvem a mensagem de erro da API (IA desligada, limite do dia...). */
export async function enviar<T>(
  caminho: string,
  corpo?: unknown,
  metodo: 'POST' | 'PUT' = 'POST',
): Promise<{ ok: true; dados: T } | { ok: false; mensagem: string }> {
  const resposta = await fetch(`${API_URL}${caminho}`, {
    method: metodo,
    headers: corpo ? { 'content-type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = (await resposta.json().catch(() => null)) as
    (T & { message?: string | string[]; erros?: { mensagem: string }[] }) | null;
  if (resposta.ok) return { ok: true, dados: dados as T };
  // Erros de validação trazem a lista campo a campo: mostra as mensagens.
  const mensagem = dados?.erros?.length
    ? dados.erros.map((e) => e.mensagem).join(' · ')
    : Array.isArray(dados?.message)
      ? dados.message.join(' ')
      : dados?.message;
  return { ok: false, mensagem: mensagem ?? `A API respondeu ${resposta.status}` };
}

export function solicitarFicha(id: string) {
  return enviar<SituacaoFicha>(`/licitacoes/${encodeURIComponent(id)}/ficha`);
}

export function perguntarAoEdital(id: string, pergunta: string) {
  return enviar<PerguntaRespondida>(`/licitacoes/${encodeURIComponent(id)}/perguntas`, {
    pergunta,
  });
}

export interface FichaRecente {
  licitacaoId: number;
  nota: number;
  resumo: string;
  criadoEm: string;
  objeto: string;
  orgaoNome: string;
  municipio: string | null;
  uf: string | null;
  valorEstimado: number | null;
}

/** Sem cache: a vitrine mostra a ficha nova assim que ela fica pronta. */
export function buscarFichasRecentes(): Promise<FichaRecente[]> {
  return obter('/analises');
}
