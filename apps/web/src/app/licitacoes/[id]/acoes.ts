'use server';

import { refresh } from 'next/cache';
import { perguntarAoEdital, solicitarFicha, solicitarLeituraEdital } from '@/lib/api';

/** Pede ao worker para ler o edital e atualiza a página com a nova situação. */
export async function lerEdital(id: string): Promise<void> {
  if (!/^\d+$/.test(id)) return;
  await solicitarLeituraEdital(id);
  refresh();
}

export interface EstadoAcao {
  erro: string | null;
}

/** Pede a ficha à IA (vai para a fila do worker). */
export async function gerarFicha(id: string, _anterior: EstadoAcao): Promise<EstadoAcao> {
  if (!/^\d+$/.test(id)) return { erro: 'Licitação inválida' };
  const resultado = await solicitarFicha(id);
  if (!resultado.ok) return { erro: resultado.mensagem };
  refresh();
  return { erro: null };
}

/** Faz uma pergunta ao edital; a resposta aparece no histórico da página. */
export async function perguntar(
  id: string,
  _anterior: EstadoAcao,
  dados: FormData,
): Promise<EstadoAcao> {
  // Os botões de sugestão enviam "sugestao"; o campo de texto envia "pergunta".
  const pergunta = String(dados.get('sugestao') ?? dados.get('pergunta') ?? '').trim();
  if (!/^\d+$/.test(id)) return { erro: 'Licitação inválida' };
  if (pergunta.length < 3) return { erro: 'Escreva uma pergunta.' };
  const resultado = await perguntarAoEdital(id, pergunta.slice(0, 500));
  if (!resultado.ok) return { erro: resultado.mensagem };
  refresh();
  return { erro: null };
}
