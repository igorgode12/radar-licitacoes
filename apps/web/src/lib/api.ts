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

async function obter<T>(caminho: string, init?: RequestInit): Promise<T> {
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
