const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const moedaCompacta = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const numero = new Intl.NumberFormat('pt-BR');
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export const formatarMoeda = (valor: number | null) =>
  valor === null ? 'Sigiloso' : moeda.format(valor);
export const formatarMoedaCompacta = (valor: number) => moedaCompacta.format(valor);
export const formatarNumero = (valor: number) => numero.format(valor);
export const formatarDataHora = (iso: string | null) =>
  iso ? dataHora.format(new Date(iso)) : '—';

/** "encerra hoje", "encerra em 3 dias"... */
export function prazoRestante(iso: string | null, agora = new Date()): string {
  if (!iso) return 'sem prazo informado';
  const horas = (new Date(iso).getTime() - agora.getTime()) / 3_600_000;
  if (horas < 0) return 'encerrada';
  if (horas < 24) return 'encerra em menos de 24 h';
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'encerra em 1 dia' : `encerra em ${dias} dias`;
}

export const MODALIDADES_FILTRO: { id: number; nome: string }[] = [
  { id: 6, nome: 'Pregão eletrônico' },
  { id: 8, nome: 'Dispensa' },
  { id: 4, nome: 'Concorrência eletrônica' },
  { id: 9, nome: 'Inexigibilidade' },
  { id: 12, nome: 'Credenciamento' },
  { id: 7, nome: 'Pregão presencial' },
  { id: 5, nome: 'Concorrência presencial' },
  { id: 1, nome: 'Leilão eletrônico' },
  { id: 15, nome: 'Chamada pública' },
];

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
