/**
 * Regras sobre os documentos publicados no PNCP: quais valem a pena ler e em que formato estão.
 *
 * Uma licitação costuma ter o edital, o termo de referência e anexos, mas também atas,
 * recursos e documentos de empresas participantes. Só os primeiros dizem as regras.
 */

export interface DocumentoPublicado {
  tipoId: number | null;
  tipoNome: string | null;
  titulo: string | null;
}

/** Tipos do PNCP que descrevem as regras da compra. */
const TIPOS_DE_REGRA = new Set([
  1, // Aviso de Contratação Direta
  2, // Edital
  4, // Termo de Referência
  5, // Anteprojeto
  6, // Projeto Básico
]);

const NOME_DE_REGRA = /edital|termo de refer|aviso de contrata|projeto b[aá]sico|anteprojeto/i;
/** Em "Outros documentos", só anexos e retificações do edital. */
const TITULO_DE_REGRA = /edital|termo.?de.?refer|anexo|retifica|errata|\bTR\b/i;
const TITULO_DESCARTE = /\bata\b|recurso|impugna|homologa|adjudica|contrato_|habilita|proposta/i;

export function vaiSerLido(doc: DocumentoPublicado): boolean {
  if (doc.tipoId != null && TIPOS_DE_REGRA.has(doc.tipoId)) return true;
  if (doc.tipoNome && NOME_DE_REGRA.test(doc.tipoNome)) return true;
  const titulo = doc.titulo ?? '';
  return TITULO_DE_REGRA.test(titulo) && !TITULO_DESCARTE.test(titulo);
}

/** Ordem de leitura: edital primeiro, depois termo de referência, depois anexos. */
export function prioridade(doc: DocumentoPublicado): number {
  const texto = `${doc.tipoNome ?? ''} ${doc.titulo ?? ''}`;
  if (doc.tipoId === 2 || /edital/i.test(texto)) return 0;
  if (doc.tipoId === 4 || /termo.?de.?refer/i.test(texto)) return 1;
  if (doc.tipoId === 1) return 2;
  return 3;
}

export type Formato = 'pdf' | 'zip' | 'rar' | '7z' | 'doc' | 'html' | 'desconhecido';

/** Descobre o formato pelos primeiros bytes (o PNCP manda quase tudo como octet-stream). */
export function detectarFormato(bytes: Uint8Array): Formato {
  const inicio = (n: number) => String.fromCharCode(...bytes.subarray(0, n));
  // Alguns PDFs trazem lixo antes do cabeçalho: procura %PDF no primeiro 1 KB.
  if (String.fromCharCode(...bytes.subarray(0, 1024)).includes('%PDF-')) return 'pdf';
  if (inicio(4) === 'PK\x03\x04') return 'zip';
  if (inicio(4) === 'Rar!') return 'rar';
  if (inicio(2) === '7z') return '7z';
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0)
    return 'doc';
  if (/^\s*<(!doctype|html)/i.test(inicio(64))) return 'html';
  return 'desconhecido';
}
