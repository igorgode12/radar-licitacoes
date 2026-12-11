'use client';

import { useActionState, useRef } from 'react';
import { DOCUMENTOS, UFS, type PerfilEmpresa } from '@/lib/perfil';
import { salvarPerfil, type EstadoPerfil } from './acoes';

const inicial: EstadoPerfil = { erro: null };

/** Empresa fictícia para demonstrar o match sem digitar tudo. */
const EXEMPLO: PerfilEmpresa = {
  nome: 'TecnoSul Informática',
  descricao:
    'Revenda de equipamentos de informática: notebooks, computadores desktop, monitores, impressoras, nobreaks, teclados, mouses e periféricos. Também fazemos instalação e manutenção de redes e computadores.',
  ufs: ['SC', 'PR', 'RS'],
  valorMinimo: 10000,
  valorMaximo: 2000000,
  mePequena: true,
  documentos: ['habilitacao_juridica', 'regularidade_fiscal', 'qualificacao_tecnica'],
};

const campo =
  'w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700';

export function FormularioPerfil({
  perfil,
  novo,
}: {
  perfil: PerfilEmpresa | null;
  novo: boolean;
}) {
  const [estado, acao, salvando] = useActionState(salvarPerfil, inicial);
  const formulario = useRef<HTMLFormElement>(null);

  function preencherExemplo() {
    const f = formulario.current;
    if (!f) return;
    (f.elements.namedItem('nome') as HTMLInputElement).value = EXEMPLO.nome;
    (f.elements.namedItem('descricao') as HTMLTextAreaElement).value = EXEMPLO.descricao;
    (f.elements.namedItem('valorMinimo') as HTMLInputElement).value = String(EXEMPLO.valorMinimo);
    (f.elements.namedItem('valorMaximo') as HTMLInputElement).value = String(EXEMPLO.valorMaximo);
    (f.elements.namedItem('mePequena') as HTMLInputElement).checked = EXEMPLO.mePequena;
    f.querySelectorAll<HTMLInputElement>('input[name="ufs"]').forEach((c) => {
      c.checked = EXEMPLO.ufs.includes(c.value);
    });
    f.querySelectorAll<HTMLInputElement>('input[name="documentos"]').forEach((c) => {
      c.checked = EXEMPLO.documentos.includes(c.value as PerfilEmpresa['documentos'][number]);
    });
  }

  return (
    <form ref={formulario} action={acao} className="flex flex-col gap-6">
      {novo && (
        <button
          type="button"
          onClick={preencherExemplo}
          className="w-fit rounded-full border border-violet-300 px-3 py-1 text-xs text-violet-800 hover:bg-violet-50 dark:border-violet-800 dark:text-violet-300 dark:hover:bg-violet-950/40"
        >
          Preencher com uma empresa de exemplo
        </button>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Nome da empresa</span>
        <input name="nome" required defaultValue={perfil?.nome} className={campo} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">O que a empresa vende ou faz?</span>
        <span className="text-xs text-zinc-500">
          Escreva como explicaria a um cliente: produtos, serviços, marcas. É isso que a IA compara
          com cada licitação.
        </span>
        <textarea
          name="descricao"
          required
          rows={4}
          defaultValue={perfil?.descricao}
          placeholder="Ex.: Fornecemos material de limpeza e descartáveis: detergentes, desinfetantes, papel toalha, sacos de lixo..."
          className={campo}
        />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Em quais estados a empresa atende?</legend>
        <span className="text-xs text-zinc-500">Deixe tudo desmarcado para o Brasil inteiro.</span>
        <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-9">
          {UFS.map((uf) => (
            <label
              key={uf}
              className="flex cursor-pointer items-center justify-center rounded-md border border-zinc-300 py-1 text-xs has-checked:border-violet-600 has-checked:bg-violet-600 has-checked:text-white dark:border-zinc-700"
            >
              <input
                type="checkbox"
                name="ufs"
                value={uf}
                defaultChecked={perfil?.ufs.includes(uf)}
                className="sr-only"
              />
              {uf}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">
          Tamanho de contrato que interessa (R$)
        </legend>
        <div className="flex gap-3">
          <input
            name="valorMinimo"
            inputMode="numeric"
            placeholder="Mínimo (opcional)"
            defaultValue={perfil?.valorMinimo ?? undefined}
            className={campo}
          />
          <input
            name="valorMaximo"
            inputMode="numeric"
            placeholder="Máximo (opcional)"
            defaultValue={perfil?.valorMaximo ?? undefined}
            className={campo}
          />
        </div>
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="mePequena"
          defaultChecked={perfil?.mePequena ?? true}
          className="mt-0.5"
        />
        <span>
          <span className="font-medium">Somos micro ou pequena empresa (ME/EPP)</span>
          <span className="block text-xs text-zinc-500">
            Muitas licitações têm itens só para elas ou dão preferência no desempate.
          </span>
        </span>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Quais documentos a empresa já tem?</legend>
        <span className="text-xs text-zinc-500">
          Na ficha de cada edital, mostramos o que é exigido e se você já tem.
        </span>
        {DOCUMENTOS.map((d) => (
          <label key={d.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="documentos"
              value={d.id}
              defaultChecked={perfil?.documentos.includes(d.id)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">{d.titulo}</span>
              <span className="block text-xs text-zinc-500">{d.exemplo}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {estado.erro && <p className="text-sm text-red-700">{estado.erro}</p>}

      <button
        type="submit"
        disabled={salvando}
        className="w-fit rounded-lg bg-violet-700 px-5 py-2.5 font-medium text-white hover:bg-violet-600 disabled:opacity-60"
      >
        {salvando
          ? 'Salvando…'
          : novo
            ? 'Cadastrar e procurar licitações'
            : 'Salvar e procurar de novo'}
      </button>
    </form>
  );
}
