import Link from 'next/link';
import { Suspense } from 'react';
import { empresaAtual } from '@/lib/empresa';
import { Marca } from './marca';

/** Barra do topo: navegação e o sino de oportunidades da empresa deste navegador. */
export function Cabecalho() {
  return (
    <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/85 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/85">
      <nav className="mx-auto flex w-full max-w-4xl items-center gap-5 px-6 py-3 text-sm">
        <Link href="/" aria-label="Faro, página inicial">
          <Marca />
        </Link>
        <Link href="/licitacoes" className="text-zinc-600 hover:underline dark:text-zinc-400">
          Licitações abertas
        </Link>
        <span className="ml-auto">
          <Suspense fallback={null}>
            <MenuEmpresa />
          </Suspense>
        </span>
      </nav>
    </header>
  );
}

async function MenuEmpresa() {
  const atual = await empresaAtual().catch(() => null);
  if (!atual) {
    return (
      <Link
        href="/empresa"
        className="rounded-lg bg-marca px-3 py-1.5 font-medium text-white hover:opacity-90"
      >
        Cadastrar minha empresa
      </Link>
    );
  }
  const { empresa } = atual;
  return (
    <Link
      href="/oportunidades"
      className="flex items-center gap-3 rounded-lg border border-zinc-300 px-3 py-1.5 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      aria-label={`${empresa.oportunidadesNovas} oportunidades novas`}
    >
      <span className="relative">
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {empresa.oportunidadesNovas > 0 && (
          <span className="absolute -top-2 -right-2.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 font-semibold text-white">
            {empresa.oportunidadesNovas > 99 ? '99+' : empresa.oportunidadesNovas}
          </span>
        )}
      </span>
      <span className="max-w-40 truncate">{empresa.nome}</span>
    </Link>
  );
}
