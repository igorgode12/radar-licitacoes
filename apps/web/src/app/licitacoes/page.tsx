import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { buscarLicitacoes, type LicitacaoResumo } from '@/lib/api';
import {
  MODALIDADES_FILTRO,
  UFS,
  formatarDataHora,
  formatarMoeda,
  formatarNumero,
  prazoRestante,
} from '@/lib/formatar';

export const metadata: Metadata = { title: 'Licitações abertas · Radar de Licitações' };

type Params = Record<string, string | string[] | undefined>;
const CAMPOS = ['busca', 'uf', 'modalidade', 'valorMin', 'valorMax', 'ordem', 'pagina'] as const;

/** Só repassa à API os filtros conhecidos, um valor por campo. */
function montarQuery(params: Params): URLSearchParams {
  const query = new URLSearchParams();
  for (const campo of CAMPOS) {
    const valor = params[campo];
    const texto = Array.isArray(valor) ? valor[0] : valor;
    if (texto) query.set(campo, texto);
  }
  return query;
}

export default function LicitacoesPage(props: PageProps<'/licitacoes'>) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Licitações abertas</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Licitações recebendo propostas agora, coletadas do Portal Nacional de Contratações
          Públicas.
        </p>
      </header>
      <Suspense fallback={<Carregando />}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<'/licitacoes'>, 'searchParams'>) {
  const params = await searchParams;
  const query = montarQuery(params);
  const resultado = await buscarLicitacoes(query.toString()).catch(() => null);

  return (
    <>
      <Filtros query={query} />
      {!resultado ? (
        <Aviso>Não foi possível carregar as licitações. Confira se a API está no ar.</Aviso>
      ) : resultado.total === 0 ? (
        <Aviso>Nenhuma licitação encontrada com esses filtros.</Aviso>
      ) : (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {formatarNumero(resultado.total)} licitações · página {resultado.pagina} de{' '}
            {formatarNumero(resultado.totalPaginas)}
          </p>
          <ul className="flex flex-col gap-3">
            {resultado.itens.map((l) => (
              <Cartao key={l.id} licitacao={l} />
            ))}
          </ul>
          <Paginacao
            query={query}
            pagina={resultado.pagina}
            totalPaginas={resultado.totalPaginas}
          />
        </>
      )}
    </>
  );
}

const estiloCampo =
  'h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900';

function Filtros({ query }: { query: URLSearchParams }) {
  const valor = (campo: string) => query.get(campo) ?? '';
  return (
    <form
      method="get"
      className="grid gap-3 rounded-xl border border-zinc-200 p-4 sm:grid-cols-6 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1 text-sm sm:col-span-3">
        Buscar no objeto ou órgão
        <input
          name="busca"
          defaultValue={valor('busca')}
          placeholder="notebook, merenda, pavimentação..."
          className={estiloCampo}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        UF
        <select name="uf" defaultValue={valor('uf')} className={estiloCampo}>
          <option value="">Todas</option>
          {UFS.map((uf) => (
            <option key={uf}>{uf}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        Modalidade
        <select name="modalidade" defaultValue={valor('modalidade')} className={estiloCampo}>
          <option value="">Todas</option>
          {MODALIDADES_FILTRO.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        Valor mínimo (R$)
        <input
          name="valorMin"
          type="number"
          min={0}
          defaultValue={valor('valorMin')}
          className={estiloCampo}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        Valor máximo (R$)
        <input
          name="valorMax"
          type="number"
          min={0}
          defaultValue={valor('valorMax')}
          className={estiloCampo}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Ordenar por
        <select name="ordem" defaultValue={valor('ordem')} className={estiloCampo}>
          <option value="encerramento">Prazo mais próximo</option>
          <option value="valor">Maior valor</option>
          <option value="recentes">Mais recentes</option>
        </select>
      </label>
      <div className="flex items-end gap-2">
        <button
          type="submit"
          className="h-10 flex-1 rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Filtrar
        </button>
        <Link
          href="/licitacoes"
          className="flex h-10 items-center rounded-lg px-3 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          Limpar
        </Link>
      </div>
    </form>
  );
}

function Cartao({ licitacao: l }: { licitacao: LicitacaoResumo }) {
  return (
    <li>
      <Link
        href={`/licitacoes/${l.id}`}
        className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
            {l.modalidadeNome}
          </span>
          {l.uf && (
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
              {l.municipio ? `${l.municipio} · ${l.uf}` : l.uf}
            </span>
          )}
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
            {prazoRestante(l.dataEncerramentoProposta)}
          </span>
        </div>
        <p className="line-clamp-2 font-medium">{l.objeto}</p>
        <div className="flex flex-wrap justify-between gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <span className="truncate">{l.orgaoNome}</span>
          <span>
            <strong className="text-zinc-900 dark:text-zinc-100">
              {formatarMoeda(l.valorEstimado)}
            </strong>{' '}
            · até {formatarDataHora(l.dataEncerramentoProposta)}
          </span>
        </div>
      </Link>
    </li>
  );
}

function Paginacao({
  query,
  pagina,
  totalPaginas,
}: {
  query: URLSearchParams;
  pagina: number;
  totalPaginas: number;
}) {
  const link = (destino: number) => {
    const nova = new URLSearchParams(query);
    nova.set('pagina', String(destino));
    return `/licitacoes?${nova}`;
  };
  const estilo =
    'rounded-lg border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800';
  return (
    <nav className="flex justify-between">
      {pagina > 1 ? (
        <Link href={link(pagina - 1)} className={estilo}>
          ← Anterior
        </Link>
      ) : (
        <span />
      )}
      {pagina < totalPaginas && (
        <Link href={link(pagina + 1)} className={estilo}>
          Próxima →
        </Link>
      )}
    </nav>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
      {children}
    </p>
  );
}

function Carregando() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando licitações">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" />
      ))}
    </div>
  );
}
