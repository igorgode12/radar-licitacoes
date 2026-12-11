/**
 * O PNCP devolve datas sem fuso ("2026-11-30T08:00:00"), no horário de Brasília.
 * Convertemos para Date (UTC) assumindo -03:00 (o Brasil não tem mais horário de verão).
 */
export function dataBrasilia(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const temFuso = /([zZ]|[+-]\d{2}:?\d{2})$/.test(valor);
  const data = new Date(temFuso ? valor : `${valor}-03:00`);
  return Number.isNaN(data.getTime()) ? null : data;
}
