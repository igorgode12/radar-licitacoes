'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  chaveDaEmpresa,
  COOKIE_EMPRESA,
  marcarOportunidadesVistas,
  salvarPerfilNaApi,
  type CategoriaDocumento,
} from '@/lib/empresa';

export interface EstadoPerfil {
  erro: string | null;
}

function numero(valor: FormDataEntryValue | null): number | null {
  const texto = String(valor ?? '')
    .replace(/[^\d,]/g, '')
    .replace(',', '.');
  return texto ? Number(texto) : null;
}

/** Cria ou atualiza o perfil; no cadastro, guarda a chave da empresa num cookie. */
export async function salvarPerfil(
  _anterior: EstadoPerfil,
  dados: FormData,
): Promise<EstadoPerfil> {
  const chave = await chaveDaEmpresa();
  const resultado = await salvarPerfilNaApi(chave, {
    nome: String(dados.get('nome') ?? ''),
    descricao: String(dados.get('descricao') ?? ''),
    ufs: dados.getAll('ufs').map(String),
    valorMinimo: numero(dados.get('valorMinimo')),
    valorMaximo: numero(dados.get('valorMaximo')),
    mePequena: dados.get('mePequena') === 'on',
    documentos: dados.getAll('documentos').map(String) as CategoriaDocumento[],
  });
  if (!resultado.ok) return { erro: resultado.mensagem };

  if (!chave && 'chave' in resultado.dados) {
    (await cookies()).set(COOKIE_EMPRESA, resultado.dados.chave, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 365 * 24 * 3600,
    });
  }
  redirect('/oportunidades');
}

/** Ao abrir a lista, os avisos deixam de contar no sino. */
export async function marcarVistas(): Promise<void> {
  const chave = await chaveDaEmpresa();
  if (chave) await marcarOportunidadesVistas(chave);
}

/** "Sair": este navegador esquece a empresa (o cadastro continua no banco). */
export async function sairDaEmpresa(): Promise<void> {
  (await cookies()).delete(COOKIE_EMPRESA);
  redirect('/empresa');
}
