/**
 * Divisão do texto do edital em trechos ("chunks") para busca e RAG.
 *
 * Cada trecho guarda a página de origem, para a IA poder citar "Edital, p. 12".
 * Os cortes preferem fim de parágrafo, depois fim de frase, e há uma sobreposição
 * entre trechos vizinhos para uma exigência não ser cortada ao meio.
 */

export interface PaginaTexto {
  pagina: number;
  texto: string;
}

export interface Trecho {
  pagina: number;
  /** Posição do trecho dentro do documento (0, 1, 2...). */
  ordem: number;
  texto: string;
}

export interface OpcoesTrechos {
  /** Tamanho alvo, em caracteres (~250 tokens em português por 1.000 caracteres). */
  tamanho?: number;
  sobreposicao?: number;
  /** Trechos menores que isso (ex.: só um número de página) são descartados. */
  minimo?: number;
}

/** Normaliza o texto extraído do PDF: hifenização de fim de linha, espaços e linhas vazias. */
export function limparTexto(texto: string): string {
  return texto
    .replace(/\r\n?/g, '\n')
    .replace(/(\p{L})-\n(\p{L})/gu, '$1$2')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Remove cabeçalhos e rodapés repetidos (nome do órgão, endereço, "Página 3 de 40").
 * Uma linha que aparece nas bordas de pelo menos metade das páginas não é conteúdo:
 * só polui os trechos e a busca. Números são ignorados na comparação.
 */
export function removerCabecalhosRepetidos(paginas: PaginaTexto[], bordas = 6): PaginaTexto[] {
  if (paginas.length < 3) return paginas;
  const chave = (linha: string) =>
    linha.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  const linhasDe = (p: PaginaTexto) => p.texto.split('\n');
  const naBorda = (linhas: string[]) => [...linhas.slice(0, bordas), ...linhas.slice(-bordas)];

  const contagem = new Map<string, number>();
  for (const pagina of paginas) {
    for (const k of new Set(naBorda(linhasDe(pagina)).map(chave))) {
      if (k.length > 0) contagem.set(k, (contagem.get(k) ?? 0) + 1);
    }
  }
  const repetidas = new Set(
    [...contagem].filter(([, n]) => n >= Math.max(3, paginas.length / 2)).map(([k]) => k),
  );
  if (repetidas.size === 0) return paginas;

  return paginas.map((pagina) => {
    const linhas = linhasDe(pagina);
    const limpas = linhas.filter((linha, i) => {
      const borda = i < bordas || i >= linhas.length - bordas;
      return !(borda && repetidas.has(chave(linha)));
    });
    return { ...pagina, texto: limpas.join('\n') };
  });
}

/** Encontra o melhor ponto de corte antes de `limite`, sem voltar demais. */
function pontoDeCorte(texto: string, limite: number, minimo: number): number {
  if (limite >= texto.length) return texto.length;
  const janela = texto.slice(minimo, limite);
  for (const separador of ['\n\n', '\n', '. ', '; ', ', ', ' ']) {
    const posicao = janela.lastIndexOf(separador);
    if (posicao !== -1) return minimo + posicao + separador.length;
  }
  return limite;
}

export function dividirEmTrechos(paginas: PaginaTexto[], opcoes: OpcoesTrechos = {}): Trecho[] {
  const tamanho = opcoes.tamanho ?? 1200;
  const sobreposicao = opcoes.sobreposicao ?? 200;
  const minimo = opcoes.minimo ?? 20;
  const trechos: Trecho[] = [];

  for (const { pagina, texto: bruto } of removerCabecalhosRepetidos(paginas)) {
    const texto = limparTexto(bruto);
    let inicio = 0;
    while (inicio < texto.length) {
      const fim = pontoDeCorte(texto, inicio + tamanho, inicio + Math.floor(tamanho / 2));
      const pedaco = texto.slice(inicio, fim).trim();
      if (pedaco.length >= minimo) trechos.push({ pagina, ordem: trechos.length, texto: pedaco });
      if (fim >= texto.length) break;
      // Recua para sobrepor, mas sempre avança pelo menos metade do trecho.
      const proximo = pontoDeCorte(texto, fim - sobreposicao, fim - Math.floor(tamanho / 2));
      inicio = Math.max(proximo, inicio + Math.floor(tamanho / 2));
    }
  }
  return trechos;
}
