import { BadRequestException } from '@nestjs/common';
import { lerFiltros } from './filtros.js';

describe('lerFiltros', () => {
  it('aplica padrões quando nada é informado', () => {
    expect(lerFiltros({})).toEqual({ ordem: 'encerramento', pagina: 1, tamanho: 20 });
  });

  it('converte tipos da query string e normaliza a UF', () => {
    expect(
      lerFiltros({
        uf: ' sp ',
        modalidade: '6',
        valorMin: '1000',
        pagina: '3',
        busca: ' notebook ',
      }),
    ).toMatchObject({ uf: 'SP', modalidade: 6, valorMin: 1000, pagina: 3, busca: 'notebook' });
  });

  it('ignora campos vazios vindos do formulário', () => {
    expect(lerFiltros({ uf: '', busca: '', modalidade: '' })).toEqual({
      ordem: 'encerramento',
      pagina: 1,
      tamanho: 20,
    });
  });

  it('responde 400 com a lista de campos inválidos', () => {
    try {
      lerFiltros({ uf: 'São Paulo', tamanho: '500', valorMin: '10', valorMax: '5' });
      expect.unreachable();
    } catch (erro) {
      expect(erro).toBeInstanceOf(BadRequestException);
      const corpo = (erro as BadRequestException).getResponse() as { erros: { campo: string }[] };
      expect(corpo.erros.map((e) => e.campo).sort()).toEqual(['tamanho', 'uf', 'valorMin']);
    }
  });

  it('rejeita faixa de valor invertida', () => {
    expect(() => lerFiltros({ valorMin: '10', valorMax: '5' })).toThrow(BadRequestException);
  });
});
