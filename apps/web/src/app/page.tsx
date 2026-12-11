import Link from 'next/link';
import { Suspense } from 'react';
import { buscarEstatisticas, buscarFichasRecentes } from '@/lib/api';
import { formatarDataHora, formatarMoedaCompacta, formatarNumero } from '@/lib/formatar';

const etapas = [
  {
    titulo: 'Encontra',
    texto: 'Busca as licitações abertas no PNCP e avisa quando uma combina com a sua empresa.',
  },
  { titulo: 'Lê', texto: 'A IA lê o edital inteiro, página por página, por você.' },
  { titulo: 'Avalia', texto: 'Nota, prazos, documentos e riscos, cada um com a página do edital.' },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-10 px-6 py-16">
      <div className="flex flex-col gap-4">
        <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
          Projeto de portfólio · IA lendo editais de verdade
        </span>
        <h1 className="text-4xl font-semibold tracking-tight">Radar de Licitações</h1>
        <p className="max-w-xl text-lg text-zinc-600 dark:text-zinc-400">
          Agentes de IA que encontram licitações públicas para a sua empresa, leem o edital e dizem
          se vale a pena participar.
        </p>
        <Link
          href="/licitacoes"
          className="w-fit rounded-lg bg-zinc-900 px-5 py-3 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Ver licitações abertas
        </Link>
      </div>

      <Suspense
        fallback={<div className="h-24 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />}
      >
        <Numeros />
      </Suspense>

      <Suspense
        fallback={
          <div className="h-48 animate-pulse rounded-xl bg-violet-50 dark:bg-violet-950/30" />
        }
      >
        <Vitrine />
      </Suspense>

      <ol className="grid gap-4 sm:grid-cols-3">
        {etapas.map((etapa, i) => (
          <li
            key={etapa.titulo}
            className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
          >
            <span className="text-sm text-zinc-500">{i + 1}</span>
            <h2 className="font-medium">{etapa.titulo}</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{etapa.texto}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}

async function Numeros() {
  const estatisticas = await buscarEstatisticas().catch(() => null);
  if (!estatisticas || estatisticas.abertas === 0) return null;

  const ufLider = estatisticas.porUf[0];
  const cartoes = [
    { rotulo: 'Licitações abertas agora', valor: formatarNumero(estatisticas.abertas) },
    { rotulo: 'Valor estimado em disputa', valor: formatarMoedaCompacta(estatisticas.valorTotal) },
    {
      rotulo: 'Estado com mais licitações',
      valor: ufLider?.uf ? `${ufLider.uf} · ${formatarNumero(ufLider.total)}` : '—',
    },
  ];

  return (
    <section className="flex flex-col gap-2">
      <dl className="grid gap-3 sm:grid-cols-3">
        {cartoes.map((c) => (
          <div key={c.rotulo} className="rounded-xl bg-zinc-100 p-4 dark:bg-zinc-900">
            <dt className="text-sm text-zinc-600 dark:text-zinc-400">{c.rotulo}</dt>
            <dd className="text-2xl font-semibold">{c.valor}</dd>
          </div>
        ))}
      </dl>
      {estatisticas.ultimaColeta && (
        <p className="text-xs text-zinc-500">
          Última coleta no PNCP: {formatarDataHora(estatisticas.ultimaColeta.finalizadaEm)}
        </p>
      )}
    </section>
  );
}

function corDaNota(nota: number) {
  if (nota >= 7) return 'bg-emerald-600';
  if (nota >= 4) return 'bg-amber-500';
  return 'bg-red-600';
}

/** Editais que a IA já analisou: o atalho para ver a ficha pronta. */
async function Vitrine() {
  const fichas = await buscarFichasRecentes().catch(() => []);
  if (fichas.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-medium">Editais já analisados pela IA</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Clique para ver a ficha completa e perguntar qualquer coisa ao edital.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {fichas.map((f) => (
          <li key={f.licitacaoId}>
            <Link
              href={`/licitacoes/${f.licitacaoId}`}
              className="flex h-full gap-3 rounded-xl border border-violet-200 bg-violet-50/40 p-4 transition hover:border-violet-400 hover:bg-violet-50 dark:border-violet-900/60 dark:bg-violet-950/20 dark:hover:border-violet-700"
            >
              <span
                className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg text-white ${corDaNota(f.nota)}`}
              >
                <span className="text-lg leading-none font-semibold">{f.nota}</span>
                <span className="text-[9px] opacity-90">de 10</span>
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="line-clamp-2 text-sm font-medium">{f.resumo}</span>
                <span className="text-xs text-zinc-500">
                  {[f.municipio, f.uf].filter(Boolean).join('/') || f.orgaoNome}
                  {f.valorEstimado ? ` · ${formatarMoedaCompacta(f.valorEstimado)}` : ''}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
