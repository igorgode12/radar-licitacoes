import { describe, expect, it, vi } from 'vitest';
import { ArquivoGrandeDemais, ClientePncp, ErroPncp, formatarDataPncp } from './cliente.js';
import { dataBrasilia } from './datas.js';
import type { ContratacaoPncp, PaginaPncp } from './tipos.js';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

function pagina(numero: number, total: number, itens: number): PaginaPncp<ContratacaoPncp> {
  return {
    data: Array.from({ length: itens }, (_, i) => ({
      numeroControlePNCP: `x-${numero}-${i}`,
    })) as ContratacaoPncp[],
    totalRegistros: total * itens,
    totalPaginas: total,
    numeroPagina: numero,
    paginasRestantes: total - numero,
    empty: itens === 0,
  };
}

function cliente(fetch: ReturnType<typeof vi.fn>) {
  const dormir = vi.fn().mockResolvedValue(undefined);
  return {
    dormir,
    cliente: new ClientePncp({ fetch: fetch as unknown as typeof globalThis.fetch, dormir }),
  };
}

describe('ClientePncp', () => {
  it('monta a URL de propostas abertas com os filtros', async () => {
    const fetch = vi.fn().mockResolvedValue(json(pagina(1, 1, 1)));
    const { cliente: c } = cliente(fetch);

    await c.listarPropostasAbertas({
      dataFinal: new Date('2027-12-31T12:00:00Z'),
      pagina: 2,
      uf: 'SP',
      modalidade: 6,
    });

    const url = new URL(fetch.mock.calls[0]![0] as string);
    expect(url.pathname).toBe('/api/consulta/v1/contratacoes/proposta');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      dataFinal: '20271231',
      pagina: '2',
      tamanhoPagina: '50',
      uf: 'SP',
      codigoModalidadeContratacao: '6',
    });
  });

  it('percorre todas as páginas', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(pagina(1, 3, 2)))
      .mockResolvedValueOnce(json(pagina(2, 3, 2)))
      .mockResolvedValueOnce(json(pagina(3, 3, 2)));
    const { cliente: c } = cliente(fetch);

    const vistas: number[] = [];
    for await (const p of c.paginar((n) =>
      c.listarPropostasAbertas({ dataFinal: new Date(), pagina: n }),
    )) {
      vistas.push(p.numeroPagina);
    }

    expect(vistas).toEqual([1, 2, 3]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('trata 204 como página vazia', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const { cliente: c } = cliente(fetch);

    const resultado = await c.listarPropostasAbertas({ dataFinal: new Date(), pagina: 1 });
    expect(resultado.data).toEqual([]);
    expect(resultado.empty).toBe(true);
    expect(await c.listarItens({ cnpj: '1', ano: 2026, sequencial: 1 })).toEqual([]);
  });

  it('repete em erro 500 e em falha de rede, com backoff exponencial', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ erro: 'instável' }, 503))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(json([{ numeroItem: 1, descricao: 'Notebook' }]));
    const { cliente: c, dormir } = cliente(fetch);

    const itens = await c.listarItens({ cnpj: '123', ano: 2026, sequencial: 7 });

    expect(itens).toEqual([{ numeroItem: 1, descricao: 'Notebook' }]);
    expect(fetch.mock.calls[0]![0]).toBe(
      'https://pncp.gov.br/api/pncp/v1/orgaos/123/compras/2026/7/itens',
    );
    const esperas = dormir.mock.calls.map(([ms]) => ms as number).filter((ms) => ms >= 1000);
    expect(esperas).toEqual([1000, 2000]);
  });

  it('não repete em erro 400 e informa o status', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ message: 'Tamanho de página inválido' }, 400));
    const { cliente: c } = cliente(fetch);

    await expect(
      c.listarPropostasAbertas({ dataFinal: new Date(), pagina: 1, tamanhoPagina: 500 }),
    ).rejects.toMatchObject({ name: 'ErroPncp', status: 400 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('desiste depois de esgotar as tentativas', async () => {
    const fetch = vi.fn().mockResolvedValue(json({}, 500));
    const { cliente: c } = cliente(fetch);

    await expect(c.listarArquivos({ cnpj: '1', ano: 2026, sequencial: 1 })).rejects.toBeInstanceOf(
      ErroPncp,
    );
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});

describe('datas', () => {
  it('formata AAAAMMDD', () => {
    expect(formatarDataPncp(new Date('2026-12-11T10:00:00Z'))).toBe('20261211');
  });

  it('interpreta datas sem fuso como horário de Brasília', () => {
    expect(dataBrasilia('2026-11-30T08:00:00')?.toISOString()).toBe('2026-11-30T11:00:00.000Z');
    expect(dataBrasilia('2026-11-30T08:00:00Z')?.toISOString()).toBe('2026-11-30T08:00:00.000Z');
    expect(dataBrasilia(null)).toBeNull();
    expect(dataBrasilia('não é data')).toBeNull();
  });

  describe('baixarArquivo', () => {
    const url = 'https://pncp.gov.br/pncp-api/v1/orgaos/1/compras/2026/1/arquivos/1';

    it('devolve os bytes e o nome do arquivo', async () => {
      const fetch = vi.fn().mockResolvedValue(
        new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { 'content-disposition': 'attachment; filename="edital 01.pdf"' },
        }),
      );
      const arquivo = await cliente(fetch).cliente.baixarArquivo(url);
      expect([...arquivo.bytes]).toEqual([37, 80, 68, 70]);
      expect(arquivo.nomeArquivo).toBe('edital 01.pdf');
    });

    it('recusa endereços fora do PNCP sem fazer a chamada', async () => {
      const fetch = vi.fn();
      const { cliente: c } = cliente(fetch);
      await expect(c.baixarArquivo('https://exemplo.com/edital.pdf')).rejects.toThrow(ErroPncp);
      await expect(c.baixarArquivo('http://pncp.gov.br/arquivo')).rejects.toThrow(ErroPncp);
      await expect(c.baixarArquivo('https://pncp.gov.br.exemplo.com/x')).rejects.toThrow(ErroPncp);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('recusa arquivos acima do limite sem repetir a tentativa', async () => {
      const fetch = vi
        .fn()
        .mockResolvedValue(
          new Response(new Uint8Array(2048), { headers: { 'content-length': '2048' } }),
        );
      await expect(
        cliente(fetch).cliente.baixarArquivo(url, { limiteBytes: 1024 }),
      ).rejects.toThrow(ArquivoGrandeDemais);
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });
});
