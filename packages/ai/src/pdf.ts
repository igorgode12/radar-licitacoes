/**
 * Extração do texto de PDFs, página por página (com unpdf, que usa o pdf.js da Mozilla).
 *
 * PDFs escaneados são só imagens: quase não têm texto. Eles são detectados aqui
 * para a interface avisar "edital escaneado" em vez de fingir que leu (OCR fica para depois).
 */
import type { PaginaTexto } from './trechos.js';

export interface PdfExtraido {
  paginas: PaginaTexto[];
  totalPaginas: number;
  /** true quando a média de caracteres por página indica um documento escaneado. */
  escaneado: boolean;
}

/** Abaixo disso, em média por página, o PDF é tratado como imagem escaneada. */
const MINIMO_CARACTERES_POR_PAGINA = 80;

export async function extrairTextoPdf(bytes: Uint8Array): Promise<PdfExtraido> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  // O pdf.js transfere (e esvazia) o buffer recebido: trabalha sobre uma cópia.
  const documento = await getDocumentProxy(new Uint8Array(bytes));
  try {
    const { totalPages, text } = await extractText(documento, { mergePages: false });
    const paginas = text.map((texto, i) => ({ pagina: i + 1, texto }));
    const caracteres = paginas.reduce((soma, p) => soma + p.texto.replace(/\s/g, '').length, 0);
    return {
      paginas: paginas.filter((p) => p.texto.trim().length > 0),
      totalPaginas: totalPages,
      escaneado: totalPages > 0 && caracteres / totalPages < MINIMO_CARACTERES_POR_PAGINA,
    };
  } finally {
    // Libera a memória do pdf.js (o tipo exportado pelo unpdf omite o método).
    await (documento as unknown as { destroy?: () => Promise<void> }).destroy?.();
  }
}
