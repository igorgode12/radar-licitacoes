import type { NovaLicitacao, NovoDocumento, NovoItemLicitacao } from '@radar/db';
import { dataBrasilia, type ArquivoPncp, type ContratacaoPncp, type ItemPncp } from '@radar/pncp';

const textoOuNull = (valor: string | null | undefined): string | null => {
  const limpo = valor?.trim();
  return limpo ? limpo : null;
};

const numeroOuNull = (valor: number | null | undefined): number | null =>
  typeof valor === 'number' && Number.isFinite(valor) ? valor : null;

/** Converte uma contratação do PNCP numa linha da tabela `licitacao`. */
export function mapearLicitacao(c: ContratacaoPncp): NovaLicitacao {
  return {
    numeroControlePncp: c.numeroControlePNCP,
    orgaoCnpj: c.orgaoEntidade.cnpj,
    orgaoNome: c.orgaoEntidade.razaoSocial.trim(),
    unidadeNome: textoOuNull(c.unidadeOrgao?.nomeUnidade),
    uf: textoOuNull(c.unidadeOrgao?.ufSigla)?.toUpperCase() ?? null,
    municipio: textoOuNull(c.unidadeOrgao?.municipioNome),
    codigoIbge: textoOuNull(c.unidadeOrgao?.codigoIbge),
    anoCompra: c.anoCompra,
    sequencialCompra: c.sequencialCompra,
    numeroCompra: textoOuNull(c.numeroCompra),
    modalidadeId: c.modalidadeId,
    modalidadeNome: c.modalidadeNome,
    modoDisputa: textoOuNull(c.modoDisputaNome),
    situacao: textoOuNull(c.situacaoCompraNome),
    objeto: c.objetoCompra.trim(),
    informacaoComplementar: textoOuNull(c.informacaoComplementar),
    valorEstimado: numeroOuNull(c.valorTotalEstimado),
    srp: c.srp ?? false,
    dataPublicacao: dataBrasilia(c.dataPublicacaoPncp),
    dataAberturaProposta: dataBrasilia(c.dataAberturaProposta),
    dataEncerramentoProposta: dataBrasilia(c.dataEncerramentoProposta),
    atualizadoNoPncpEm: dataBrasilia(c.dataAtualizacaoGlobal),
    linkOrigem: textoOuNull(c.linkSistemaOrigem),
    dadosBrutos: c,
  };
}

export function mapearItem(licitacaoId: number, item: ItemPncp): NovoItemLicitacao {
  return {
    licitacaoId,
    numeroItem: item.numeroItem,
    descricao: item.descricao.trim(),
    quantidade: numeroOuNull(item.quantidade),
    unidadeMedida: textoOuNull(item.unidadeMedida),
    valorUnitarioEstimado: numeroOuNull(item.valorUnitarioEstimado),
    valorTotal: numeroOuNull(item.valorTotal),
    materialOuServico: textoOuNull(item.materialOuServicoNome),
    beneficio: textoOuNull(item.tipoBeneficioNome),
    criterioJulgamento: textoOuNull(item.criterioJulgamentoNome),
  };
}

export function mapearDocumento(licitacaoId: number, arquivo: ArquivoPncp): NovoDocumento {
  return {
    licitacaoId,
    sequencial: arquivo.sequencialDocumento,
    titulo: arquivo.titulo.trim(),
    tipoId: arquivo.tipoDocumentoId ?? null,
    tipoNome: textoOuNull(arquivo.tipoDocumentoNome),
    url: arquivo.url,
    publicadoEm: dataBrasilia(arquivo.dataPublicacaoPncp),
    ativo: arquivo.statusAtivo ?? true,
  };
}

/** O PNCP às vezes repete um registro na mesma página; o upsert em lote não aceita duplicatas. */
export function semDuplicatas<T>(linhas: T[], chave: (linha: T) => string): T[] {
  return [...new Map(linhas.map((linha) => [chave(linha), linha])).values()];
}
