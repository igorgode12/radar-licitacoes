import type { ContratacaoPncp } from '@radar/pncp';
import { mapearDocumento, mapearItem, mapearLicitacao, semDuplicatas } from './mapeamento.js';

const contratacao: ContratacaoPncp = {
  numeroControlePNCP: '46634044000174-1-000400/2025',
  anoCompra: 2025,
  sequencialCompra: 400,
  numeroCompra: ' 135 ',
  objetoCompra: '  Plataforma online de tours virtuais  ',
  informacaoComplementar: '',
  modalidadeId: 6,
  modalidadeNome: 'Pregão - Eletrônico',
  modoDisputaNome: 'Aberto',
  situacaoCompraNome: 'Divulgada no PNCP',
  srp: null,
  valorTotalEstimado: 70000,
  dataPublicacaoPncp: '2026-11-27T13:25:00',
  dataAberturaProposta: '2026-11-30T08:00:00',
  dataEncerramentoProposta: '2026-12-14T09:00:00',
  dataAtualizacaoGlobal: '2026-11-27T13:28:03',
  linkSistemaOrigem: '',
  orgaoEntidade: { cnpj: '46634044000174', razaoSocial: 'MUNICIPIO DE SOROCABA ' },
  unidadeOrgao: { nomeUnidade: 'Prefeitura', municipioNome: 'Sorocaba', ufSigla: 'sp' },
};

describe('mapearLicitacao', () => {
  it('converte campos, limpa textos e ajusta datas para o fuso de Brasília', () => {
    const linha = mapearLicitacao(contratacao);

    expect(linha).toMatchObject({
      numeroControlePncp: '46634044000174-1-000400/2025',
      orgaoNome: 'MUNICIPIO DE SOROCABA',
      uf: 'SP',
      municipio: 'Sorocaba',
      numeroCompra: '135',
      objeto: 'Plataforma online de tours virtuais',
      informacaoComplementar: null,
      linkOrigem: null,
      valorEstimado: 70000,
      srp: false,
    });
    expect(linha.dataEncerramentoProposta?.toISOString()).toBe('2026-12-14T12:00:00.000Z');
    expect(linha.dadosBrutos).toBe(contratacao);
  });

  it('aceita licitação sem unidade e sem valor estimado (sigiloso)', () => {
    const linha = mapearLicitacao({ ...contratacao, unidadeOrgao: null, valorTotalEstimado: null });
    expect(linha.uf).toBeNull();
    expect(linha.valorEstimado).toBeNull();
  });
});

describe('mapearItem e mapearDocumento', () => {
  it('mapeia o benefício ME/EPP do item', () => {
    expect(
      mapearItem(1, {
        numeroItem: 1,
        descricao: 'Notebook ',
        quantidade: 300,
        valorUnitarioEstimado: 4500.5,
        tipoBeneficioNome: 'Participação exclusiva para ME/EPP',
        materialOuServicoNome: 'Material',
      }),
    ).toMatchObject({
      licitacaoId: 1,
      descricao: 'Notebook',
      beneficio: 'Participação exclusiva para ME/EPP',
      materialOuServico: 'Material',
    });
  });

  it('mapeia o documento do edital', () => {
    expect(
      mapearDocumento(1, {
        sequencialDocumento: 61,
        titulo: 'edital.pdf',
        tipoDocumentoId: 2,
        tipoDocumentoNome: 'Edital',
        url: 'https://pncp.gov.br/pncp-api/v1/orgaos/1/compras/2025/400/arquivos/61',
        statusAtivo: true,
      }),
    ).toMatchObject({ sequencial: 61, tipoNome: 'Edital', ativo: true });
  });
});

describe('semDuplicatas', () => {
  it('mantém a última ocorrência de cada chave', () => {
    const linhas = [
      { k: 'a', v: 1 },
      { k: 'b', v: 2 },
      { k: 'a', v: 3 },
    ];
    expect(semDuplicatas(linhas, (l) => l.k)).toEqual([
      { k: 'a', v: 3 },
      { k: 'b', v: 2 },
    ]);
  });
});
