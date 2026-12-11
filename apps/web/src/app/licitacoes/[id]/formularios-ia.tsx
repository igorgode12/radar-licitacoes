'use client';

import { useActionState } from 'react';
import { gerarFicha, perguntar, type EstadoAcao } from './acoes';

const inicial: EstadoAcao = { erro: null };

export function BotaoGerarFicha({ id, deNovo }: { id: string; deNovo: boolean }) {
  const [estado, acao, enviando] = useActionState(gerarFicha.bind(null, id), inicial);
  return (
    <form action={acao} className="flex flex-col items-end gap-1">
      <button
        type="submit"
        disabled={enviando}
        className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white hover:bg-violet-600 disabled:opacity-60"
      >
        {enviando ? 'Enviando…' : deNovo ? 'Gerar de novo' : 'Gerar ficha com IA'}
      </button>
      {estado.erro && <p className="max-w-xs text-right text-xs text-red-700">{estado.erro}</p>}
    </form>
  );
}

const SUGESTOES = [
  'Quais documentos preciso apresentar?',
  'Qual o prazo de entrega?',
  'Em quantos dias recebo o pagamento?',
  'Existe multa por atraso?',
];

export function PerguntarAoEdital({ id }: { id: string }) {
  const [estado, acao, enviando] = useActionState(perguntar.bind(null, id), inicial);
  return (
    <form action={acao} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          name="pergunta"
          required
          minLength={3}
          maxLength={500}
          disabled={enviando}
          placeholder="Ex.: Qual a garantia exigida?"
          aria-label="Pergunta para a IA sobre o edital"
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={enviando}
          className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white hover:bg-violet-600 disabled:opacity-60"
        >
          {enviando ? 'Pensando…' : 'Perguntar'}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {SUGESTOES.map((s) => (
          <button
            key={s}
            type="submit"
            name="sugestao"
            value={s}
            disabled={enviando}
            formNoValidate
            className="rounded-full border border-zinc-300 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            {s}
          </button>
        ))}
      </div>
      {estado.erro && <p className="text-sm text-red-700">{estado.erro}</p>}
    </form>
  );
}
