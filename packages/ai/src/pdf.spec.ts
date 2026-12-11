import { describe, expect, it } from 'vitest';
import { extrairTextoPdf } from './pdf.js';
import { criarPdfDeTeste } from './pdf-de-teste.js';

const paragrafo =
  'A empresa vencedora deverá apresentar atestado de capacidade técnica e certidões negativas.';

describe('extrairTextoPdf', () => {
  it('extrai o texto de cada página, com acentos', async () => {
    const pdf = criarPdfDeTeste([
      `EDITAL DE PREGÃO ELETRÔNICO Nº 12/2026\n${paragrafo}`,
      `ANEXO I - TERMO DE REFERÊNCIA\nPrazo de entrega: 30 dias. ${paragrafo}`,
    ]);

    const resultado = await extrairTextoPdf(pdf);

    expect(resultado.totalPaginas).toBe(2);
    expect(resultado.escaneado).toBe(false);
    expect(resultado.paginas[0]).toMatchObject({ pagina: 1 });
    expect(resultado.paginas[0]!.texto).toContain('PREGÃO ELETRÔNICO');
    expect(resultado.paginas[1]!.texto).toContain('Prazo de entrega: 30 dias');
  });

  it('marca como escaneado um PDF praticamente sem texto', async () => {
    const resultado = await extrairTextoPdf(criarPdfDeTeste(['', '1', '']));
    expect(resultado.escaneado).toBe(true);
    expect(resultado.paginas.map((p) => p.pagina)).toEqual([2]);
  });

  it('não altera o buffer recebido', async () => {
    const pdf = criarPdfDeTeste([paragrafo]);
    await extrairTextoPdf(pdf);
    expect(pdf.byteLength).toBeGreaterThan(0);
  });
});
