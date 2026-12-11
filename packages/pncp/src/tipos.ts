/**
 * Tipos das respostas da API do PNCP (apenas os campos que usamos).
 * Referência: https://pncp.gov.br/api/consulta/swagger-ui/index.html
 *
 * Datas chegam sem fuso horário ("2026-11-30T08:00:00") e estão no horário de Brasília.
 */

export interface OrgaoEntidade {
  cnpj: string;
  razaoSocial: string;
  esferaId?: string | null;
  poderId?: string | null;
}

export interface UnidadeOrgao {
  codigoUnidade?: string | null;
  nomeUnidade?: string | null;
  codigoIbge?: string | null;
  municipioNome?: string | null;
  ufSigla?: string | null;
  ufNome?: string | null;
}

export interface ContratacaoPncp {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  numeroCompra?: string | null;
  processo?: string | null;
  objetoCompra: string;
  informacaoComplementar?: string | null;
  modalidadeId: number;
  modalidadeNome: string;
  modoDisputaId?: number | null;
  modoDisputaNome?: string | null;
  situacaoCompraId?: number | null;
  situacaoCompraNome?: string | null;
  srp?: boolean | null;
  valorTotalEstimado?: number | null;
  valorTotalHomologado?: number | null;
  dataPublicacaoPncp?: string | null;
  dataAberturaProposta?: string | null;
  dataEncerramentoProposta?: string | null;
  dataAtualizacaoGlobal?: string | null;
  linkSistemaOrigem?: string | null;
  orgaoEntidade: OrgaoEntidade;
  unidadeOrgao?: UnidadeOrgao | null;
  [campo: string]: unknown;
}

export interface PaginaPncp<T> {
  data: T[];
  totalRegistros: number;
  totalPaginas: number;
  numeroPagina: number;
  paginasRestantes: number;
  empty: boolean;
}

export interface ItemPncp {
  numeroItem: number;
  descricao: string;
  quantidade?: number | null;
  unidadeMedida?: string | null;
  valorUnitarioEstimado?: number | null;
  valorTotal?: number | null;
  materialOuServico?: string | null;
  materialOuServicoNome?: string | null;
  tipoBeneficio?: number | null;
  tipoBeneficioNome?: string | null;
  criterioJulgamentoNome?: string | null;
  situacaoCompraItemNome?: string | null;
  [campo: string]: unknown;
}

export interface ArquivoPncp {
  sequencialDocumento: number;
  titulo: string;
  tipoDocumentoId?: number | null;
  tipoDocumentoNome?: string | null;
  url: string;
  dataPublicacaoPncp?: string | null;
  statusAtivo?: boolean | null;
  [campo: string]: unknown;
}

/** Identifica uma contratação nos endpoints de detalhe. */
export interface ChaveCompra {
  cnpj: string;
  ano: number;
  sequencial: number;
}

/** Tabela de modalidades do PNCP (GET /api/pncp/v1/modalidades, conferida em 2026-12-11). */
export const MODALIDADES: Record<number, string> = {
  1: 'Leilão - Eletrônico',
  2: 'Diálogo Competitivo',
  3: 'Concurso',
  4: 'Concorrência - Eletrônica',
  5: 'Concorrência - Presencial',
  6: 'Pregão - Eletrônico',
  7: 'Pregão - Presencial',
  8: 'Dispensa',
  9: 'Inexigibilidade',
  10: 'Manifestação de Interesse',
  11: 'Pré-qualificação',
  12: 'Credenciamento',
  13: 'Leilão - Presencial',
  14: 'Inaplicabilidade da Licitação',
  15: 'Chamada pública',
  16: 'Concorrência - Eletrônica Internacional',
  17: 'Concorrência - Presencial Internacional',
  18: 'Pregão - Eletrônico Internacional',
  19: 'Pregão - Presencial Internacional',
  20: 'Diálogo Competitivo Internacional',
};
