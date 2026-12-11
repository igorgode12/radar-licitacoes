import { describe, expect, it } from 'vitest';
import { detectarFormato, prioridade, vaiSerLido } from './documentos.js';

const doc = (tipoId: number | null, tipoNome: string | null, titulo: string) => ({
  tipoId,
  tipoNome,
  titulo,
});

describe('vaiSerLido', () => {
  it.each([
    doc(2, 'Edital', 'EDITAL_001.pdf'),
    doc(4, 'Termo de Referência', 'TR.pdf'),
    doc(1, 'Aviso de Contratação Direta', 'aviso.pdf'),
    doc(16, 'Outros Documentos', 'Anexo_IX__Valor_de_referencia.pdf'),
    doc(16, 'Outros Documentos', '3_TERMO_RETIFICACAO_DO_EDITAL.pdf'),
  ])('lê documentos com as regras da compra: %o', (d) => {
    expect(vaiSerLido(d)).toBe(true);
  });

  it.each([
    doc(16, 'Outros Documentos', '079 FARMERS ASSISTENCIA VETERINARIA LTDA.pdf'),
    doc(16, 'Outros Documentos', 'ATA HABILITACAO/PROPOSTAS (673902)'),
    doc(16, 'Outros Documentos', 'Rejeicao Recurso BRASCON.pdf'),
    doc(16, 'Outros Documentos', 'HOMOLOGACAO (673906)'),
    doc(3, 'Minuta do Contrato', 'MINUTA DO TERMO DE CONTRATO.rar'),
  ])('ignora atas, recursos e documentos de participantes: %o', (d) => {
    expect(vaiSerLido(d)).toBe(false);
  });
});

describe('prioridade', () => {
  it('põe o edital antes do termo de referência e dos anexos', () => {
    const ordenados = [
      doc(16, 'Outros Documentos', 'Anexo I.pdf'),
      doc(4, 'Termo de Referência', 'TR.pdf'),
      doc(2, 'Edital', 'Edital.pdf'),
    ].sort((a, b) => prioridade(a) - prioridade(b));
    expect(ordenados.map((d) => d.tipoId)).toEqual([2, 4, 16]);
  });
});

describe('detectarFormato', () => {
  const bytes = (s: string) => new TextEncoder().encode(s);

  it.each([
    ['%PDF-1.7\n...', 'pdf'],
    ['\n\n%PDF-1.4', 'pdf'],
    ['PK\x03\x04resto', 'zip'],
    ['Rar!\x1a\x07', 'rar'],
    ['<!DOCTYPE html><html>', 'html'],
    ['qualquer coisa', 'desconhecido'],
  ])('%j → %s', (conteudo, formato) => {
    expect(detectarFormato(bytes(conteudo))).toBe(formato);
  });
});
