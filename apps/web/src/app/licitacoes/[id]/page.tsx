import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { buscarLicitacao } from '@/lib/api';
import { formatarDataHora, formatarMoeda, formatarNumero, prazoRestante } from '@/lib/formatar';
import { Edital } from './edital';
import { AnaliseIa } from './ficha';

export default function LicitacaoPage(props: PageProps<'/licitacoes/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-10">
      <Link href="/licitacoes" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
        ← Voltar para a lista
      </Link>
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />}
      >
        <Detalhe params={props.params} />
      </Suspense>
      <Suspense
        fallback={
          <div className="h-40 animate-pulse rounded-xl bg-violet-50 dark:bg-violet-950/30" />
        }
      >
        <SecaoAnalise params={props.params} />
      </Suspense>
      <Suspense fallback={null}>
        <Itens params={props.params} />
      </Suspense>
      <Suspense
        fallback={<div className="h-40 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />}
      >
        <SecaoEdital params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function SecaoAnalise({ params }: Pick<PageProps<'/licitacoes/[id]'>, 'params'>) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return null;
  return <AnaliseIa id={id} />;
}

async function SecaoEdital({ params, searchParams }: PageProps<'/licitacoes/[id]'>) {
  const [{ id }, busca] = await Promise.all([params, searchParams]);
  const pergunta = typeof busca.q === 'string' ? busca.q.trim().slice(0, 300) : '';
  if (!/^\d+$/.test(id)) return null;
  return <Edital id={id} pergunta={pergunta} />;
}

async function Detalhe({ params }: Pick<PageProps<'/licitacoes/[id]'>, 'params'>) {
  const { id } = await params;
  const l = await buscarLicitacao(id);
  if (!l) notFound();

  const temBeneficio = l.itens.some((i) => beneficioReal(i.beneficio));

  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
            {l.modalidadeNome}
          </span>
          {l.srp && (
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
              Registro de preços
            </span>
          )}
          {temBeneficio && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200">
              Benefício para ME/EPP
            </span>
          )}
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
            {prazoRestante(l.dataEncerramentoProposta)}
          </span>
        </div>
        <h1 className="text-xl font-semibold leading-snug">{l.objeto}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          {l.orgaoNome}
          {l.unidadeNome && ` · ${l.unidadeNome}`}
          {l.municipio && ` · ${l.municipio}/${l.uf}`}
        </p>
      </header>

      <dl className="grid gap-4 rounded-xl border border-zinc-200 p-4 sm:grid-cols-3 dark:border-zinc-800">
        <Dado rotulo="Valor estimado" valor={formatarMoeda(l.valorEstimado)} />
        <Dado rotulo="Propostas a partir de" valor={formatarDataHora(l.dataAberturaProposta)} />
        <Dado rotulo="Propostas até" valor={formatarDataHora(l.dataEncerramentoProposta)} />
        <Dado
          rotulo="Número da compra"
          valor={l.numeroCompra ? `${l.numeroCompra}/${l.anoCompra}` : '—'}
        />
        <Dado rotulo="Modo de disputa" valor={l.modoDisputa ?? '—'} />
        <Dado rotulo="Situação" valor={l.situacao ?? '—'} />
      </dl>
    </article>
  );
}

/** Itens e informações extras: recolhidos, para a análise da IA ficar no alto da página. */
async function Itens({ params }: Pick<PageProps<'/licitacoes/[id]'>, 'params'>) {
  const { id } = await params;
  const l = await buscarLicitacao(id);
  if (!l) return null;
  return (
    <section className="flex flex-col gap-3">
      <details className="group rounded-xl border border-zinc-200 dark:border-zinc-800">
        <summary className="flex cursor-pointer list-none items-center justify-between p-4 font-medium">
          <span>
            O que está sendo comprado{' '}
            <span className="font-normal text-zinc-500">({l.itens.length} itens)</span>
          </span>
          <span className="text-zinc-400 transition group-open:rotate-180">▾</span>
        </summary>
        <div className="flex flex-col gap-4 px-4 pb-4">
          {l.itens.length === 0 ? (
            <Pendente detalhado={Boolean(l.detalhadoEm)} oQue="os itens" />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Descrição</th>
                    <th className="px-3 py-2 text-right font-medium">Qtd.</th>
                    <th className="px-3 py-2 text-right font-medium">Valor unit.</th>
                  </tr>
                </thead>
                <tbody>
                  {l.itens.map((item) => (
                    <tr
                      key={item.numeroItem}
                      className="border-t border-zinc-200 dark:border-zinc-800"
                    >
                      <td className="px-3 py-2 align-top text-zinc-500">{item.numeroItem}</td>
                      <td className="px-3 py-2">
                        <span className="line-clamp-3">{item.descricao}</span>
                        {beneficioReal(item.beneficio) && (
                          <span className="text-xs text-emerald-700 dark:text-emerald-400">
                            {item.beneficio}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                        {item.quantidade === null ? '—' : formatarNumero(item.quantidade)}{' '}
                        {item.unidadeMedida}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                        {formatarMoeda(item.valorUnitarioEstimado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {l.informacaoComplementar && (
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">Informação complementar</h3>
              <p className="whitespace-pre-line text-sm text-zinc-700 dark:text-zinc-300">
                {l.informacaoComplementar}
              </p>
            </div>
          )}
        </div>
      </details>
      <p className="text-sm">
        <a
          href={l.linkPncp}
          target="_blank"
          rel="noreferrer"
          className="text-blue-700 hover:underline dark:text-blue-400"
        >
          Ver no Portal Nacional de Contratações Públicas ↗
        </a>
      </p>
    </section>
  );
}

/** O PNCP usa "Sem benefício" e "Não se aplica" para dizer que não há benefício a ME/EPP. */
function beneficioReal(beneficio: string | null): beneficio is string {
  return Boolean(beneficio) && !/sem benef|n[aã]o se aplica/i.test(beneficio!);
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{rotulo}</dt>
      <dd className="font-medium">{valor}</dd>
    </div>
  );
}

function Pendente({ detalhado, oQue }: { detalhado: boolean; oQue: string }) {
  return (
    <p className="text-sm text-zinc-500">
      {detalhado
        ? `O órgão não publicou ${oQue} no PNCP.`
        : `Ainda estamos buscando ${oQue} desta licitação no PNCP.`}
    </p>
  );
}
