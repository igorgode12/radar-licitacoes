/** Perfil da empresa: tipos e listas usados no servidor e no formulário. */

export const UFS = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
];

export type CategoriaDocumento =
  | 'habilitacao_juridica'
  | 'regularidade_fiscal'
  | 'qualificacao_tecnica'
  | 'qualificacao_economica';

export const DOCUMENTOS: { id: CategoriaDocumento; titulo: string; exemplo: string }[] = [
  {
    id: 'habilitacao_juridica',
    titulo: 'Documentos da empresa',
    exemplo: 'contrato social, CNPJ',
  },
  {
    id: 'regularidade_fiscal',
    titulo: 'Impostos em dia',
    exemplo: 'certidões negativas federal, estadual, municipal, FGTS e trabalhista',
  },
  {
    id: 'qualificacao_tecnica',
    titulo: 'Experiência comprovada',
    exemplo: 'atestados de capacidade técnica de clientes anteriores',
  },
  {
    id: 'qualificacao_economica',
    titulo: 'Saúde financeira',
    exemplo: 'balanço dos últimos anos e certidão de falência',
  },
];

export interface PerfilEmpresa {
  nome: string;
  descricao: string;
  ufs: string[];
  valorMinimo: number | null;
  valorMaximo: number | null;
  mePequena: boolean;
  documentos: CategoriaDocumento[];
}
