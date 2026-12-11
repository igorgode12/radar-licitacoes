'use client';

import { useEffect, useState } from 'react';
import type { ProgressoFicha } from '@/lib/api';

const ETAPAS = [
  { id: 'lendo_edital', texto: 'Baixando e lendo o edital' },
  { id: 'preparando', texto: 'Separando o texto por página' },
  { id: 'analisando', texto: 'IA lendo o edital e preenchendo a ficha' },
] as const;

/** Etapas da geração da ficha com um cronômetro, para a espera não parecer travada. */
export function ProgressoDaFicha({ progresso }: { progresso: ProgressoFicha }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const segundos = Math.max(0, Math.round((agora - new Date(progresso.desde).getTime()) / 1000));
  const atual = ETAPAS.findIndex((e) => e.id === progresso.etapa);

  return (
    <div className="flex items-center gap-5 rounded-lg bg-white p-4 shadow-sm dark:bg-zinc-900">
      <div className="flex w-16 shrink-0 flex-col items-center">
        <span className="text-2xl font-semibold tabular-nums">{segundos}s</span>
        <span className="h-1.5 w-full overflow-hidden rounded-full bg-violet-100 dark:bg-violet-900/40">
          <span className="block h-full w-1/3 animate-[deslizar_1.2s_ease-in-out_infinite] rounded-full bg-violet-600" />
        </span>
      </div>
      <ol className="flex flex-col gap-1 text-sm">
        {progresso.etapa === 'na_fila' && (
          <li className="font-medium text-violet-800 dark:text-violet-300">
            ● Na fila: esperando a ficha de outro edital terminar…
          </li>
        )}
        {ETAPAS.map((etapa, i) => {
          const feita = atual > i;
          const agoraNela = atual === i;
          return (
            <li
              key={etapa.id}
              className={
                agoraNela
                  ? 'font-medium text-violet-800 dark:text-violet-300'
                  : feita
                    ? 'text-zinc-500 line-through decoration-zinc-300'
                    : 'text-zinc-400'
              }
            >
              {feita ? '✓' : agoraNela ? '●' : '○'} {etapa.texto}
              {agoraNela && etapa.id === 'analisando' && progresso.paginas
                ? ` (${progresso.paginas} páginas)…`
                : agoraNela
                  ? '…'
                  : ''}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
