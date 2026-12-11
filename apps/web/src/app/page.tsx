const etapas = [
  { titulo: 'Encontra', texto: 'Busca diariamente as licitações abertas no PNCP.' },
  { titulo: 'Lê', texto: 'Agentes de IA leem o edital inteiro por você.' },
  { titulo: 'Avalia', texto: 'Nota de viabilidade, prazos, documentos e riscos.' },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-10 px-6 py-24">
      <div className="flex flex-col gap-4">
        <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
          Em construção
        </span>
        <h1 className="text-4xl font-semibold tracking-tight">Radar de Licitações</h1>
        <p className="max-w-xl text-lg text-zinc-600 dark:text-zinc-400">
          Agentes de IA que encontram licitações públicas para a sua empresa, leem o edital e dizem
          se vale a pena participar.
        </p>
      </div>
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
