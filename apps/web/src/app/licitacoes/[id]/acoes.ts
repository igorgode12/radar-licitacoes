'use server';

import { refresh } from 'next/cache';
import { solicitarLeituraEdital } from '@/lib/api';

/** Pede ao worker para ler o edital e atualiza a página com a nova situação. */
export async function lerEdital(id: string): Promise<void> {
  if (!/^\d+$/.test(id)) return;
  await solicitarLeituraEdital(id);
  refresh();
}
