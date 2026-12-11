'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { marcarVistas } from '../empresa/acoes';

/** Ao abrir a lista, os avisos novos deixam de contar no sino, e o sino se atualiza. */
export function MarcarVistas({ ativo }: { ativo: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!ativo) return;
    void marcarVistas().then(() => router.refresh());
  }, [ativo, router]);
  return null;
}
