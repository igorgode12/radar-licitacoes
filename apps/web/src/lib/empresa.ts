import { cookies } from 'next/headers';
import { enviar, ErroApi, obter } from './api';
import type { CategoriaDocumento, PerfilEmpresa } from './perfil';

/** Cookie que guarda a chave da empresa (cadastro sem senha, projeto de demonstração). */
export const COOKIE_EMPRESA = 'radar_empresa';

export type { CategoriaDocumento, PerfilEmpresa } from './perfil';
export { DOCUMENTOS } from './perfil';

export interface Empresa extends PerfilEmpresa {
  id: number;
  oportunidadesNovas: number;
  oportunidades: number;
  procurando: boolean;
  erroBusca: string | null;
  funil: { abertas: number; analisadas: number; combinam: number; talvez: number };
  comparadoAte: string | null;
}

export interface Oportunidade {
  id: number;
  licitacaoId: number;
  veredito: 'combina' | 'talvez';
  motivo: string;
  itens: number[];
  similaridade: number;
  nova: boolean;
  objeto: string;
  orgaoNome: string;
  municipio: string | null;
  uf: string | null;
  valorEstimado: number | null;
  encerramento: string | null;
  nota: number | null;
}

export async function chaveDaEmpresa(): Promise<string | null> {
  const chave = (await cookies()).get(COOKIE_EMPRESA)?.value;
  return chave && /^[0-9a-f-]{36}$/i.test(chave) ? chave : null;
}

/** A empresa deste navegador, ou null se não há cadastro (ou o cadastro sumiu). */
export async function empresaAtual(): Promise<{ chave: string; empresa: Empresa } | null> {
  const chave = await chaveDaEmpresa();
  if (!chave) return null;
  try {
    return { chave, empresa: await obter<Empresa>(`/empresas/${chave}`) };
  } catch (erro) {
    if (erro instanceof ErroApi && erro.status === 404) return null;
    throw erro;
  }
}

export function buscarOportunidades(chave: string): Promise<Oportunidade[]> {
  return obter(`/empresas/${chave}/oportunidades`);
}

export function salvarPerfilNaApi(chave: string | null, perfil: PerfilEmpresa) {
  return chave
    ? enviar<Empresa>(`/empresas/${chave}`, perfil, 'PUT')
    : enviar<{ id: number; chave: string }>('/empresas', perfil);
}

export function marcarOportunidadesVistas(chave: string) {
  return enviar<{ ok: true }>(`/empresas/${chave}/oportunidades/vistas`);
}
