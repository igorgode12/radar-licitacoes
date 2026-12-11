import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { buscarOportunidades, empresaAtual, type Oportunidade } from '@/lib/empresa';
import { formatarMoedaCompacta, formatarNumero, prazoRestante } from '@/lib/formatar';
import { AtualizarEnquanto } from '../licitacoes/[id]/atualizar';
import { MarcarVistas } from './marcar-vistas';

export default function OportunidadesPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-10">
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />}
      >
        <Conteudo />
      </Suspense>
    </main>
  );
}

async function Conteudo() {
  const atual = await empresaAtual();
  if (!atual) redirect('/empresa');
  const { chave, empresa } = atual;
  const oportunidades = await buscarOportunidades(chave);
  const combinam = oportunidades.filter((o) => o.veredito === 'combina');
  const talvez = oportunidades.filter((o) => o.veredito === 'talvez');

  return (
    <>
      <AtualizarEnquanto ativo={empresa.procurando} intervaloMs={4000} />
      <MarcarVistas ativo={empresa.oportunidadesNovas > 0} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Oportunidades para {empresa.nome}</h1>
          <p className="max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
            Licitações abertas que a IA considera compatíveis com o que vocês vendem
            {empresa.ufs.length > 0 ? ` em ${empresa.ufs.join(', ')}` : ' no Brasil todo'}. A lista
            é atualizada a cada 30 minutos com as licitações novas.
          </p>
        </div>
        <Link
          href="/empresa"
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Editar perfil
        </Link>
      </header>

      {empresa.procurando && (
        <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50/60 p-4 text-sm dark:border-violet-900/60 dark:bg-violet-950/30">
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet-500 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-violet-600" />
          </span>
          <span>
            <strong>A IA está procurando.</strong> Primeiro compara seu perfil com todas as
            licitações abertas pelo significado (sem custo); depois lê as mais parecidas e decide se
            combinam. Leva cerca de 1 minuto.
          </span>
        </div>
      )}

      {empresa.funil.analisadas > 0 && <Funil {...empresa.funil} procurando={empresa.procurando} />}

      {empresa.erroBusca && !empresa.procurando && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
          A última busca falhou: {empresa.erroBusca}
        </p>
      )}

      {!empresa.procurando && oportunidades.length === 0 && !empresa.erroBusca && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Nenhuma licitação aberta combina com o perfil agora. Tente descrever melhor o que vocês
          vendem ou incluir mais estados.
        </p>
      )}

      {combinam.length > 0 && (
        <Grupo titulo={`Combinam com vocês (${combinam.length})`} lista={combinam} />
      )}
      {talvez.length > 0 && (
        <Grupo titulo={`Podem interessar: parte dos itens (${talvez.length})`} lista={talvez} />
      )}
    </>
  );
}

function Grupo({ titulo, lista }: { titulo: string; lista: Oportunidade[] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">{titulo}</h2>
      <ul className="flex flex-col gap-3">
        {lista.map((o) => (
          <li key={o.id}>
            <Cartao o={o} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cartao({ o }: { o: Oportunidade }) {
  const combina = o.veredito === 'combina';
  return (
    <Link
      href={`/licitacoes/${o.licitacaoId}`}
      className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 transition hover:border-violet-400 hover:bg-violet-50/40 dark:border-zinc-800 dark:hover:border-violet-700 dark:hover:bg-violet-950/20"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${combina ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200'}`}
        >
          {combina ? 'Combina' : 'Talvez'}
        </span>
        {o.nova && (
          <span className="rounded-full bg-violet-600 px-2 py-0.5 font-medium text-white">
            nova
          </span>
        )}
        <span className="text-zinc-500">
          {[o.municipio, o.uf].filter(Boolean).join('/') || o.orgaoNome}
          {o.valorEstimado ? ` · ${formatarMoedaCompacta(o.valorEstimado)}` : ''} ·{' '}
          {prazoRestante(o.encerramento)}
        </span>
        {o.nota != null && (
          <span className="ml-auto rounded-md bg-zinc-900 px-1.5 py-0.5 text-white dark:bg-zinc-100 dark:text-zinc-900">
            ficha: {o.nota}/10
          </span>
        )}
      </div>
      <p className="line-clamp-2 text-sm font-medium">{o.objeto}</p>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        <span className="text-violet-700 dark:text-violet-400">IA:</span> {o.motivo}
        {o.itens.length > 0 && (
          <span className="text-zinc-500">
            {' '}
            (itens {o.itens.slice(0, 8).join(', ')}
            {o.itens.length > 8 ? '…' : ''})
          </span>
        )}
      </p>
    </Link>
  );
}

/**
 * O diferencial do match em uma imagem: um filtro sem custo (busca por significado) reduz
 * milhares de licitações a poucas dezenas, e só essas a IA lê.
 */
function Funil({
  abertas,
  analisadas,
  combinam,
  talvez,
  procurando,
}: {
  abertas: number;
  analisadas: number;
  combinam: number;
  talvez: number;
  procurando: boolean;
}) {
  const etapas = [
    {
      numero: formatarNumero(abertas),
      rotulo: 'licitações abertas no Brasil',
      detalhe: 'dados públicos do PNCP',
      cor: 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100',
    },
    {
      numero: formatarNumero(analisadas),
      rotulo: 'parecidas com o que vocês vendem',
      detalhe: 'busca por significado, sem custo',
      cor: 'bg-violet-100 text-violet-950 dark:bg-violet-950/60 dark:text-violet-100',
    },
    {
      numero: formatarNumero(combinam),
      rotulo: 'combinam de verdade',
      detalhe: talvez > 0 ? `a IA leu cada uma · +${talvez} podem interessar` : 'a IA leu cada uma',
      cor: 'bg-emerald-600 text-white',
    },
  ];
  return (
    <section
      aria-label="Como a IA chegou a esta lista"
      className={`grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-stretch ${procurando ? 'opacity-70' : ''}`}
    >
      {etapas.map((e, i) => (
        <div key={e.rotulo} className="contents">
          {i > 0 && (
            <span aria-hidden className="hidden self-center text-xl text-zinc-400 sm:block">
              →
            </span>
          )}
          <div className={`flex flex-col rounded-xl px-4 py-3 ${e.cor}`}>
            <span className="text-3xl font-semibold tabular-nums">{e.numero}</span>
            <span className="text-sm font-medium">{e.rotulo}</span>
            <span className="text-xs opacity-75">{e.detalhe}</span>
          </div>
        </div>
      ))}
    </section>
  );
}
