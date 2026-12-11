import Form from 'next/form';
import {
  ErroApi,
  buscarNoEdital,
  buscarSituacaoEdital,
  type ResultadoBusca,
  type SituacaoEdital,
  type StatusDocumento,
} from '@/lib/api';
import { lerEdital } from './acoes';
import { AtualizarEnquanto } from './atualizar';

const ROTULOS: Record<StatusDocumento, { texto: string; cor: string }> = {
  pendente: {
    texto: 'não lido',
    cor: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
  lendo: {
    texto: 'lendo…',
    cor: 'bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200',
  },
  processado: {
    texto: 'lido',
    cor: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200',
  },
  sem_texto: {
    texto: 'escaneado',
    cor: 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  },
  nao_suportado: {
    texto: 'formato não suportado',
    cor: 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  },
  duplicado: {
    texto: 'cópia de outro',
    cor: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
  ignorado: {
    texto: 'não é regra da compra',
    cor: 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400',
  },
  falhou: { texto: 'falhou', cor: 'bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-200' },
};

const EXEMPLOS = ['documentos de habilitação', 'prazo de entrega', 'quando recebo o pagamento?'];

/** Seção "Edital": leitura pela IA, situação de cada documento e busca no texto. */
export async function Edital({ id, pergunta }: { id: string; pergunta: string }) {
  const situacao = await buscarSituacaoEdital(id).catch((erro: unknown) => {
    if (erro instanceof ErroApi && erro.status === 404) return null;
    throw erro;
  });
  if (!situacao) return null;
  const lido = situacao.trechos > 0;
  const lendo = situacao.emAndamento || situacao.documentos.some((d) => d.status === 'lendo');
  const resultados = lido && pergunta.length >= 2 ? await buscarNoEdital(id, pergunta) : null;

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <AtualizarEnquanto ativo={lendo} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Edital</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {lendo
              ? 'Baixando e lendo os documentos. Esta página se atualiza sozinha.'
              : lido
                ? `Lido: ${situacao.trechos} trechos indexados para busca por palavras e por significado.`
                : 'A IA baixa o edital, separa o texto por página e o prepara para perguntas.'}
          </p>
        </div>
        {!lendo && (
          <form action={lerEdital.bind(null, id)}>
            <button
              type="submit"
              className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {lido ? 'Ler de novo' : 'Ler edital com IA'}
            </button>
          </form>
        )}
      </header>

      <Documentos situacao={situacao} />

      {lido && (
        <div className="flex flex-col gap-3">
          <Form action="" scroll={false} className="flex gap-2">
            <input
              name="q"
              defaultValue={pergunta}
              placeholder="Pergunte ao edital: documentos exigidos, prazo, garantia..."
              aria-label="Buscar no edital"
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
            />
            <button
              type="submit"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Buscar
            </button>
          </Form>
          {!resultados && (
            <p className="flex flex-wrap gap-2 text-xs text-zinc-500">
              Experimente:
              {EXEMPLOS.map((exemplo) => (
                <a
                  key={exemplo}
                  href={`?q=${encodeURIComponent(exemplo)}`}
                  className="text-blue-700 hover:underline dark:text-blue-400"
                >
                  {exemplo}
                </a>
              ))}
            </p>
          )}
          {resultados && <Resultados resultados={resultados} />}
        </div>
      )}
    </section>
  );
}

function Documentos({ situacao }: { situacao: SituacaoEdital }) {
  if (situacao.documentos.length === 0) {
    return <p className="text-sm text-zinc-500">Nenhum documento publicado ainda.</p>;
  }
  // Atas, propostas, cópias...: não trazem regras da compra; ficam recolhidos.
  const secundarios = new Set(['ignorado', 'duplicado']);
  const principais = situacao.documentos.filter((d) => !secundarios.has(d.status));
  const outros = situacao.documentos.filter((d) => secundarios.has(d.status));
  return (
    <div className="flex flex-col gap-2">
      <ListaDocumentos documentos={principais} />
      {outros.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-500 hover:underline">
            Ver mais {outros.length} documentos que não trazem regras da compra (atas, propostas,
            cópias)
          </summary>
          <div className="mt-2">
            <ListaDocumentos documentos={outros} />
          </div>
        </details>
      )}
    </div>
  );
}

function ListaDocumentos({ documentos }: { documentos: SituacaoEdital['documentos'] }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {documentos.map((d) => {
        const rotulo = ROTULOS[d.status] ?? ROTULOS.pendente;
        return (
          <li key={d.id} className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs ${rotulo.cor}`}>{rotulo.texto}</span>
            {d.status === 'processado' ? (
              <a
                href={`/documentos/${d.id}/pdf`}
                target="_blank"
                className="text-blue-700 hover:underline dark:text-blue-400"
              >
                {d.titulo ?? 'Documento'}
              </a>
            ) : (
              <a href={d.url} rel="noreferrer" className="hover:underline">
                {d.titulo ?? 'Documento'}
              </a>
            )}
            {d.paginas != null && <span className="text-zinc-500">· {d.paginas} páginas</span>}
            {d.erro && d.status !== 'processado' && (
              <span className="w-full pl-1 text-xs text-zinc-500">{d.erro}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Resultados({ resultados }: { resultados: ResultadoBusca[] }) {
  if (resultados.length === 0) {
    return <p className="text-sm text-zinc-500">Nada encontrado no edital.</p>;
  }
  return (
    <ol className="flex flex-col gap-3">
      {resultados.map((r) => (
        <li key={r.trechoId} className="rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-900">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <a
              href={`/documentos/${r.documentoId}/pdf#page=${r.pagina}`}
              target="_blank"
              className="font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              {r.documento ?? 'Documento'}, p. {r.pagina} ↗
            </a>
            <span>
              · achado por{' '}
              {r.encontradoPor
                .map((m) => (m === 'palavras' ? 'palavras' : 'significado'))
                .join(' e ')}
            </span>
          </div>
          <p className="line-clamp-6 whitespace-pre-line text-zinc-800 dark:text-zinc-200">
            {r.texto}
          </p>
        </li>
      ))}
    </ol>
  );
}
