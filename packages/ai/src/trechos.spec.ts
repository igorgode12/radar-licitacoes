import { describe, expect, it } from 'vitest';
import { dividirEmTrechos, limparTexto, removerCabecalhosRepetidos } from './trechos.js';

describe('limparTexto', () => {
  it('junta palavras hifenizadas no fim da linha e normaliza espaços', () => {
    expect(limparTexto('A licita-\nção   exige\r\n\n\n\natestado')).toBe(
      'A licitação exige\n\natestado',
    );
  });
});

describe('dividirEmTrechos', () => {
  const frase = (n: number) => `Cláusula ${n}: a empresa deve apresentar o documento ${n}. `;
  const paginaLonga = Array.from({ length: 80 }, (_, i) => frase(i + 1)).join('');

  it('mantém página curta como um único trecho', () => {
    const trechos = dividirEmTrechos([{ pagina: 3, texto: 'Prazo de entrega: 30 dias corridos.' }]);
    expect(trechos).toEqual([
      { pagina: 3, ordem: 0, texto: 'Prazo de entrega: 30 dias corridos.' },
    ]);
  });

  it('respeita o tamanho máximo e corta no fim de frase', () => {
    const trechos = dividirEmTrechos([{ pagina: 1, texto: paginaLonga }], { tamanho: 500 });
    expect(trechos.length).toBeGreaterThan(5);
    for (const t of trechos) {
      expect(t.texto.length).toBeLessThanOrEqual(500);
      expect(t.texto.endsWith('.')).toBe(true);
    }
  });

  it('sobrepõe trechos vizinhos para não perder contexto', () => {
    const trechos = dividirEmTrechos([{ pagina: 1, texto: paginaLonga }], {
      tamanho: 500,
      sobreposicao: 150,
    });
    const [primeiro, segundo] = trechos;
    const finalDoPrimeiro = primeiro!.texto.slice(-60);
    expect(segundo!.texto.includes(finalDoPrimeiro.trim().split('. ').at(-1)!)).toBe(true);
  });

  it('cobre o texto inteiro, numera em ordem e guarda a página', () => {
    const trechos = dividirEmTrechos(
      [
        { pagina: 1, texto: paginaLonga },
        { pagina: 2, texto: 'Anexo I — Termo de referência com as especificações técnicas.' },
      ],
      { tamanho: 600 },
    );
    expect(trechos.map((t) => t.ordem)).toEqual(trechos.map((_, i) => i));
    expect(trechos.at(-1)).toMatchObject({ pagina: 2 });
    expect(trechos.some((t) => t.texto.includes('Cláusula 80'))).toBe(true);
  });

  it('descarta páginas sem conteúdo útil', () => {
    expect(dividirEmTrechos([{ pagina: 1, texto: '  12  ' }])).toEqual([]);
  });
});

describe('removerCabecalhosRepetidos', () => {
  const pagina = (n: number, corpo: string) => ({
    pagina: n,
    texto: `PREFEITURA MUNICIPAL DE TESTE\nSetor de Licitações\n${corpo}\nPágina ${n} de 4`,
  });

  it('tira cabeçalho e rodapé que se repetem e mantém o conteúdo', () => {
    const limpas = removerCabecalhosRepetidos([
      pagina(1, '1. DO OBJETO'),
      pagina(2, '2. DA HABILITAÇÃO'),
      pagina(3, '3. DO PAGAMENTO'),
      pagina(4, 'Setor de Licitações responsável pelo certame.'),
    ]);
    expect(limpas.map((p) => p.texto)).toEqual([
      '1. DO OBJETO',
      '2. DA HABILITAÇÃO',
      '3. DO PAGAMENTO',
      'Setor de Licitações responsável pelo certame.',
    ]);
  });

  it('não mexe em documentos curtos', () => {
    const curtas = [pagina(1, 'a'), pagina(2, 'b')];
    expect(removerCabecalhosRepetidos(curtas)).toBe(curtas);
  });
});
