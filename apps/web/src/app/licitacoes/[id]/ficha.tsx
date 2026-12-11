import {
  ErroApi,
  buscarFicha,
  buscarLicitacao,
  buscarPerguntas,
  buscarSituacaoEdital,
  type Ficha as DadosFicha,
  type FonteFicha,
  type PerguntaRespondida,
} from '@/lib/api';
import { empresaAtual } from '@/lib/empresa';
import { formatarDataHora, formatarMoeda, prazoRestante } from '@/lib/formatar';
import { AtualizarEnquanto } from './atualizar';
import { BotaoGerarFicha, PerguntarAoEdital } from './formularios-ia';
import { ProgressoDaFicha } from './progresso-ficha';

const CATEGORIAS: Record<DadosFicha['documentosExigidos'][number]['categoria'], string> = {
  habilitacao_juridica: 'Quem é a empresa',
  regularidade_fiscal: 'Impostos em dia',
  qualificacao_tecnica: 'Experiência e capacidade técnica',
  qualificacao_economica: 'Saúde financeira',
  outros: 'Outros',
};

const GRAVIDADE = {
  alta: 'bg-red-100 text-red-900 dark:bg-red-900/30 dark:text-red-200',
  media: 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  baixa: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
} as const;

type MapaDocumentos = Map<string, number>;

const dinheiro = (usd: number) =>
  `US$ ${usd.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;

/** Seção "Análise da IA": a ficha estruturada e o chat com o edital. */
export async function AnaliseIa({ id }: { id: string }) {
  const [situacao, edital, perguntas] = await Promise.all([
    buscarFicha(id),
    buscarSituacaoEdital(id),
    buscarPerguntas(id),
  ]).catch((erro: unknown) => {
    if (erro instanceof ErroApi && erro.status === 404) return [null, null, null] as const;
    throw erro;
  });
  if (!situacao || !edital || !perguntas) return null;
  // Com empresa cadastrada, a ficha mostra quais grupos de documentos ela já tem.
  const empresa = (await empresaAtual().catch(() => null))?.empresa ?? null;
  const licitacao = await buscarLicitacao(id);

  // A ficha cita o documento pelo nome; o link precisa do id para abrir o PDF.
  const documentos: MapaDocumentos = new Map(
    edital.documentos
      .filter((d) => d.status === 'processado' && d.titulo)
      .map((d) => [d.titulo!, d.id]),
  );
  const lido = edital.trechos > 0;
  const { analise } = situacao;

  return (
    <section className="flex flex-col gap-5 rounded-xl border border-violet-200 bg-violet-50/40 p-4 dark:border-violet-900/60 dark:bg-violet-950/20">
      <AtualizarEnquanto ativo={situacao.emAndamento} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Análise da IA</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {!situacao.iaAtiva
              ? 'IA desligada neste ambiente (falta a chave da API).'
              : situacao.emAndamento
                ? 'A IA está lendo o edital inteiro. Leva cerca de 1 minuto; a página se atualiza sozinha.'
                : analise
                  ? 'Ficha preenchida pela IA. Cada informação aponta a página do edital.'
                  : 'A IA lê o edital inteiro e resume o que importa para decidir se vale participar.'}
          </p>
        </div>
        {situacao.iaAtiva && !situacao.emAndamento && (
          <BotaoGerarFicha id={id} deNovo={Boolean(analise)} />
        )}
      </header>

      {situacao.erro && !situacao.emAndamento && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
          A última tentativa falhou: {situacao.erro}
        </p>
      )}

      {situacao.emAndamento && situacao.progresso && (
        <ProgressoDaFicha progresso={situacao.progresso} />
      )}

      {analise && !situacao.emAndamento && (
        <FichaEdital
          ficha={analise.ficha}
          documentos={documentos}
          temDocumentos={empresa ? new Set(empresa.documentos) : null}
          valorEstimado={licitacao?.valorEstimado ?? null}
          encerramento={licitacao?.dataEncerramentoProposta ?? null}
        />
      )}

      {analise && (
        <p className="text-xs text-zinc-500">
          {analise.modelo} · {analise.tokensEntrada.toLocaleString('pt-BR')} tokens lidos +{' '}
          {analise.tokensSaida.toLocaleString('pt-BR')} escritos · custo{' '}
          {dinheiro(analise.custoUsd)}
          {analise.textoParcial && ' · edital muito longo: só o começo foi lido'}
        </p>
      )}

      {lido && situacao.iaAtiva && (
        <div className="flex flex-col gap-3 border-t border-violet-200 pt-4 dark:border-violet-900/60">
          <h3 className="text-sm font-medium">Pergunte ao edital</h3>
          <PerguntarAoEdital id={id} />
          <Conversa perguntas={perguntas} />
        </div>
      )}
    </section>
  );
}

function Pagina({ fonte, documentos }: { fonte: FonteFicha; documentos: MapaDocumentos }) {
  if (fonte.pagina == null) return null;
  const documentoId = fonte.documento ? documentos.get(fonte.documento) : undefined;
  const rotulo = `p. ${fonte.pagina}`;
  if (!documentoId) return <span className="text-xs text-zinc-500">{rotulo}</span>;
  return (
    <a
      href={`/documentos/${documentoId}/pdf#page=${fonte.pagina}`}
      target="_blank"
      title={fonte.documento ?? undefined}
      className="text-xs whitespace-nowrap text-blue-700 hover:underline dark:text-blue-400"
    >
      {rotulo} ↗
    </a>
  );
}

function corDaNota(nota: number) {
  if (nota >= 7) return 'bg-emerald-600';
  if (nota >= 4) return 'bg-amber-500';
  return 'bg-red-600';
}

function FichaEdital({
  ficha,
  documentos,
  temDocumentos,
  valorEstimado,
  encerramento,
}: {
  ficha: DadosFicha;
  documentos: MapaDocumentos;
  /** Categorias que a empresa diz ter; null = sem empresa cadastrada. */
  temDocumentos: Set<string> | null;
  valorEstimado: number | null;
  encerramento: string | null;
}) {
  const porCategoria = Object.entries(CATEGORIAS)
    .map(([categoria, titulo]) => ({
      categoria,
      titulo,
      itens: ficha.documentosExigidos.filter((d) => d.categoria === categoria),
    }))
    .filter((g) => g.itens.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <Veredito ficha={ficha} />

      <dl className="grid gap-2 sm:grid-cols-3">
        <Destaque rotulo="Valor estimado" valor={formatarMoeda(valorEstimado)} />
        <Destaque
          rotulo="Propostas até"
          valor={formatarDataHora(encerramento)}
          detalhe={prazoRestante(encerramento)}
        />
        <Destaque
          rotulo="Pequena empresa (ME/EPP)"
          valor={ficha.beneficioMeEpp.existe ? 'Tem preferência' : 'Sem benefício'}
          positivo={ficha.beneficioMeEpp.existe}
        />
      </dl>

      <div className="flex gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-zinc-900 dark:text-zinc-100">{ficha.resumo}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            <strong>Para pequena empresa:</strong> {ficha.justificativaNota}
          </p>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Bloco titulo="Prazos">
          {ficha.prazos.length === 0 && <Vazio />}
          {ficha.prazos.map((p, i) => (
            <Linha key={i} fonte={p} documentos={documentos}>
              <strong className="font-medium">{p.evento}:</strong> {p.quando}
            </Linha>
          ))}
        </Bloco>

        <Bloco titulo="Riscos">
          {ficha.riscos.length === 0 && <Vazio />}
          {ficha.riscos.map((r, i) => (
            <Linha key={i} fonte={r} documentos={documentos}>
              <span
                className={`mr-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${GRAVIDADE[r.gravidade]}`}
              >
                {r.gravidade === 'media' ? 'média' : r.gravidade}
              </span>
              {r.risco}
            </Linha>
          ))}
        </Bloco>

        <Bloco titulo="Documentos exigidos">
          {porCategoria.length === 0 && <Vazio />}
          {porCategoria.map((g) => (
            <li key={g.titulo} className="flex flex-col gap-1">
              <span className="flex items-center gap-2 text-xs font-medium text-zinc-500">
                {g.titulo}
                {temDocumentos && g.categoria !== 'outros' && (
                  <span
                    className={
                      temDocumentos.has(g.categoria)
                        ? 'rounded-full bg-emerald-100 px-1.5 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200'
                        : 'rounded-full bg-red-100 px-1.5 text-red-900 dark:bg-red-900/30 dark:text-red-200'
                    }
                  >
                    {temDocumentos.has(g.categoria)
                      ? '✓ sua empresa tem'
                      : '✗ sua empresa não marcou'}
                  </span>
                )}
              </span>
              <ul className="flex flex-col gap-1">
                {g.itens.map((d, i) => (
                  <Linha key={i} fonte={d} documentos={documentos}>
                    {d.nome}
                  </Linha>
                ))}
              </ul>
            </li>
          ))}
        </Bloco>

        <Bloco titulo="Condições">
          <Linha fonte={ficha.beneficioMeEpp} documentos={documentos}>
            <strong className="font-medium">
              Benefício para pequena empresa: {ficha.beneficioMeEpp.existe ? 'sim' : 'não'}
            </strong>{' '}
            · {ficha.beneficioMeEpp.detalhe}
          </Linha>
          <Linha fonte={ficha.garantia} documentos={documentos}>
            <strong className="font-medium">
              Garantia em dinheiro: {ficha.garantia.exigida ? 'exigida' : 'não'}
            </strong>{' '}
            · {ficha.garantia.detalhe}
          </Linha>
          {ficha.requisitosTecnicos.map((r, i) => (
            <Linha key={i} fonte={r} documentos={documentos}>
              {r.requisito}
            </Linha>
          ))}
        </Bloco>
      </div>
    </div>
  );
}

/**
 * A resposta à pergunta "vale a pena?" em uma frase, a partir da nota e do risco mais grave.
 * Determinística (sem nova chamada à IA): vale também para fichas já geradas.
 */
function Veredito({ ficha }: { ficha: DadosFicha }) {
  const ordem = { alta: 0, media: 1, baixa: 2 } as const;
  const principal = [...ficha.riscos].sort((a, b) => ordem[a.gravidade] - ordem[b.gravidade])[0];
  const titulo =
    ficha.nota >= 7
      ? 'Vale a pena participar'
      : ficha.nota >= 4
        ? 'Vale tentar, com atenção'
        : 'Difícil para uma pequena empresa';
  return (
    <div className="flex items-center gap-4 rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
      <div
        className={`flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl text-white ${corDaNota(ficha.nota)}`}
      >
        <span className="text-2xl leading-none font-semibold">{ficha.nota}</span>
        <span className="text-[10px] opacity-90">de 10</span>
      </div>
      <div className="flex flex-col gap-0.5">
        <p className="text-lg leading-snug font-semibold">{titulo}</p>
        {principal && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Principal ponto de atenção: {principal.risco.replace(/\.$/, '').toLowerCase()}.
          </p>
        )}
      </div>
    </div>
  );
}

function Destaque({
  rotulo,
  valor,
  detalhe,
  positivo,
}: {
  rotulo: string;
  valor: string;
  detalhe?: string;
  positivo?: boolean;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white/60 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/60">
      <dt className="text-xs text-zinc-500">{rotulo}</dt>
      <dd className={`font-medium ${positivo ? 'text-emerald-700 dark:text-emerald-400' : ''}`}>
        {valor}
      </dd>
      {detalhe && <dd className="text-xs text-zinc-500">{detalhe}</dd>}
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{titulo}</h3>
      <ul className="flex flex-col gap-1.5">{children}</ul>
    </div>
  );
}

function Linha({
  fonte,
  documentos,
  children,
}: {
  fonte: FonteFicha;
  documentos: MapaDocumentos;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-sm text-zinc-800 dark:text-zinc-200">
      <span>{children}</span>
      <Pagina fonte={fonte} documentos={documentos} />
    </li>
  );
}

function Vazio() {
  return <li className="text-sm text-zinc-500">Não informado no edital.</li>;
}

function Conversa({ perguntas }: { perguntas: PerguntaRespondida[] }) {
  if (perguntas.length === 0) return null;
  return (
    <ol className="flex flex-col gap-3">
      {perguntas.map((p) => (
        <li key={p.id} className="flex flex-col gap-1.5">
          <p className="self-end rounded-lg bg-violet-700 px-3 py-2 text-sm text-white">
            {p.pergunta}
          </p>
          <div className="rounded-lg bg-white p-3 text-sm text-zinc-800 shadow-sm dark:bg-zinc-900 dark:text-zinc-200">
            <p className="whitespace-pre-line">{p.resposta}</p>
            {p.citacoes.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className="text-zinc-500">Fonte:</span>
                {p.citacoes.map((c) => (
                  <a
                    key={`${c.documentoId}-${c.pagina}`}
                    href={`/documentos/${c.documentoId}/pdf#page=${c.pagina}`}
                    target="_blank"
                    className="text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {c.documento ?? 'Documento'}, p. {c.pagina} ↗
                  </a>
                ))}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
