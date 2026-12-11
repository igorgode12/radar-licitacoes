import type { ArquivoPncp, ChaveCompra, ContratacaoPncp, ItemPncp, PaginaPncp } from './tipos.js';

export interface OpcoesCliente {
  /** Base da API de consulta. */
  urlConsulta?: string;
  /** Base da API do PNCP (detalhes: itens e arquivos). */
  urlPncp?: string;
  /** Intervalo mínimo entre requisições, para não sobrecarregar o servidor público. */
  intervaloMinimoMs?: number;
  /** Tentativas extras em falhas temporárias (rede, 429, 5xx). */
  tentativas?: number;
  /** Espera base do backoff exponencial. */
  esperaBaseMs?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Injetável nos testes para não esperar de verdade. */
  dormir?: (ms: number) => Promise<void>;
}

export class ErroPncp extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly url?: string,
  ) {
    super(message);
    this.name = 'ErroPncp';
  }
}

const dormirReal = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Formata uma data como AAAAMMDD (formato exigido pela API). */
export function formatarDataPncp(data: Date): string {
  return data.toISOString().slice(0, 10).replaceAll('-', '');
}

function paginaVazia<T>(pagina: number): PaginaPncp<T> {
  return {
    data: [],
    totalRegistros: 0,
    totalPaginas: 0,
    numeroPagina: pagina,
    paginasRestantes: 0,
    empty: true,
  };
}

/**
 * Cliente da API pública do PNCP.
 * - Sem autenticação (dados abertos).
 * - Respeita um intervalo mínimo entre chamadas.
 * - Repete com backoff exponencial em falhas temporárias.
 * - Trata 204 (sem conteúdo) como página vazia.
 */
export class ClientePncp {
  private readonly urlConsulta: string;
  private readonly urlPncp: string;
  private readonly intervaloMinimoMs: number;
  private readonly tentativas: number;
  private readonly esperaBaseMs: number;
  private readonly timeoutMs: number;
  private readonly fetch: typeof fetch;
  private readonly dormir: (ms: number) => Promise<void>;
  private ultimaChamada = 0;

  constructor(opcoes: OpcoesCliente = {}) {
    this.urlConsulta = opcoes.urlConsulta ?? 'https://pncp.gov.br/api/consulta';
    this.urlPncp = opcoes.urlPncp ?? 'https://pncp.gov.br/api/pncp';
    this.intervaloMinimoMs = opcoes.intervaloMinimoMs ?? 300;
    this.tentativas = opcoes.tentativas ?? 4;
    this.esperaBaseMs = opcoes.esperaBaseMs ?? 1000;
    this.timeoutMs = opcoes.timeoutMs ?? 30_000;
    this.fetch = opcoes.fetch ?? globalThis.fetch.bind(globalThis);
    this.dormir = opcoes.dormir ?? dormirReal;
  }

  /** Licitações com recebimento de propostas aberto e encerramento até `dataFinal`. */
  listarPropostasAbertas(params: {
    dataFinal: Date;
    pagina: number;
    tamanhoPagina?: number;
    uf?: string;
    modalidade?: number;
  }): Promise<PaginaPncp<ContratacaoPncp>> {
    const query = new URLSearchParams({
      dataFinal: formatarDataPncp(params.dataFinal),
      pagina: String(params.pagina),
      tamanhoPagina: String(params.tamanhoPagina ?? 50),
    });
    if (params.uf) query.set('uf', params.uf);
    if (params.modalidade) query.set('codigoModalidadeContratacao', String(params.modalidade));
    return this.obterPagina(`${this.urlConsulta}/v1/contratacoes/proposta?${query}`, params.pagina);
  }

  /** Percorre todas as páginas de uma listagem, uma por vez. */
  async *paginar<T>(
    buscar: (pagina: number) => Promise<PaginaPncp<T>>,
  ): AsyncGenerator<PaginaPncp<T>> {
    let pagina = 1;
    while (true) {
      const resultado = await buscar(pagina);
      if (resultado.data.length > 0) yield resultado;
      if (resultado.empty || resultado.paginasRestantes <= 0 || resultado.data.length === 0) return;
      pagina += 1;
    }
  }

  async listarItens(chave: ChaveCompra): Promise<ItemPncp[]> {
    return (await this.obterJson<ItemPncp[]>(`${this.urlCompra(chave)}/itens`)) ?? [];
  }

  async listarArquivos(chave: ChaveCompra): Promise<ArquivoPncp[]> {
    return (await this.obterJson<ArquivoPncp[]>(`${this.urlCompra(chave)}/arquivos`)) ?? [];
  }

  private urlCompra({ cnpj, ano, sequencial }: ChaveCompra): string {
    return `${this.urlPncp}/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}`;
  }

  private async obterPagina<T>(url: string, pagina: number): Promise<PaginaPncp<T>> {
    return (await this.obterJson<PaginaPncp<T>>(url)) ?? paginaVazia<T>(pagina);
  }

  /** GET com limite de ritmo e novas tentativas. Retorna `undefined` em 204. */
  private async obterJson<T>(url: string): Promise<T | undefined> {
    for (let tentativa = 0; ; tentativa++) {
      await this.respeitarRitmo();
      try {
        const resposta = await this.fetch(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (resposta.status === 204) return undefined;
        if (resposta.ok) return (await resposta.json()) as T;

        const temporario = resposta.status === 429 || resposta.status >= 500;
        if (!temporario || tentativa >= this.tentativas) {
          const corpo = await resposta.text().catch(() => '');
          throw new ErroPncp(
            `PNCP respondeu ${resposta.status}: ${corpo.slice(0, 200)}`,
            resposta.status,
            url,
          );
        }
      } catch (erro) {
        if (erro instanceof ErroPncp) throw erro;
        if (tentativa >= this.tentativas) {
          throw new ErroPncp(`Falha de rede ao chamar o PNCP: ${String(erro)}`, undefined, url);
        }
      }
      await this.dormir(this.esperaBaseMs * 2 ** tentativa);
    }
  }

  private async respeitarRitmo(): Promise<void> {
    const espera = this.ultimaChamada + this.intervaloMinimoMs - Date.now();
    if (espera > 0) await this.dormir(espera);
    this.ultimaChamada = Date.now();
  }
}
