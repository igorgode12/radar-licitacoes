'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Enquanto o worker lê o edital, recarrega os dados da página a cada poucos segundos. */
export function AtualizarEnquanto({
  ativo,
  intervaloMs = 3000,
}: {
  ativo: boolean;
  intervaloMs?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!ativo) return;
    const timer = setInterval(() => router.refresh(), intervaloMs);
    return () => clearInterval(timer);
  }, [ativo, intervaloMs, router]);
  return null;
}
