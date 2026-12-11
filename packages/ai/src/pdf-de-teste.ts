/**
 * Gera um PDF simples e válido, com uma página por texto. Usado nos testes
 * (unitários e ponta a ponta) para não depender de arquivos baixados.
 */
export function criarPdfDeTeste(paginas: string[]): Uint8Array {
  const objetos: string[] = [];
  const fonte = 3 + paginas.length * 2;
  const idsPaginas = paginas.map((_, i) => 3 + i * 2);

  objetos.push('<< /Type /Catalog /Pages 2 0 R >>');
  objetos.push(
    `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${paginas.length} >>`,
  );
  paginas.forEach((texto, i) => {
    const linhas = texto.split('\n').map((linha) => linha.replace(/[\\()]/g, '\\$&'));
    const conteudo = [
      'BT /F1 11 Tf 14 TL 50 800 Td',
      ...linhas.map((linha) => `(${linha}) Tj T*`),
      'ET',
    ].join('\n');
    objetos.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fonte} 0 R >> >> /Contents ${idsPaginas[i]! + 1} 0 R >>`,
    );
    objetos.push(
      `<< /Length ${Buffer.byteLength(conteudo, 'latin1')} >>\nstream\n${conteudo}\nendstream`,
    );
  });
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  let pdf = '%PDF-1.4\n';
  const posicoes: number[] = [];
  objetos.forEach((objeto, i) => {
    posicoes.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`;
  });
  const inicioXref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  pdf += posicoes.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'latin1'));
}
