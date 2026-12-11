import { Suspense } from 'react';
import { empresaAtual } from '@/lib/empresa';
import { FormularioPerfil } from './formulario-perfil';

export default function EmpresaPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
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
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">
          {atual ? 'Perfil da empresa' : 'Cadastre sua empresa'}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          A IA compara o que você vende com as licitações abertas no Brasil e avisa quando aparecer
          uma que combina. Sem senha: este navegador lembra da sua empresa.
        </p>
      </header>
      <FormularioPerfil perfil={atual?.empresa ?? null} novo={!atual} />
    </>
  );
}
