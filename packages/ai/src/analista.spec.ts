import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  calcularCusto,
  IaRecusou,
  MODELO_LLM,
  montarTextoEdital,
  montarTrechosChat,
} from './analista.js';
import { criarModeloClaude } from './claude.js';

describe('calcularCusto', () => {
  it('cobra o preço mais alto quando a entrada passa de 100 mil tokens', () => {
    // 114 mil lidos + 4 mil escritos = 0,057 + 0,01
    expect(calcularCusto(114_000, 4_000).custoUsd).toBe(0.067);
  });

  it('usa o preço do Haiku 5.5 por milhão de tokens', () => {
    // 40 mil tokens lidos + 5 mil escritos = 0,004 + 0,0025
    expect(calcularCusto(40_000, 5_000)).toEqual({
      tokensEntrada: 40_000,
      tokensSaida: 5_000,
      custoUsd: 0.0065,
    });
  });
});

describe('montarTextoEdital', () => {
  const paginas = [
    { documento: 'Edital.pdf', pagina: 1, texto: 'Objeto: notebooks.' },
    { documento: 'Edital.pdf', pagina: 2, texto: 'Habilitação: certidões.' },
  ];

  it('marca documento e página para o modelo citar', () => {
    const { texto, parcial } = montarTextoEdital(paginas);
    expect(texto).toContain('=== Edital.pdf | página 2 ===\nHabilitação: certidões.');
    expect(parcial).toBe(false);
  });

  it('avisa quando o edital é cortado por tamanho', () => {
    const { texto, parcial } = montarTextoEdital(paginas, 60);
    expect(parcial).toBe(true);
    expect(texto).toContain('página 1');
    expect(texto).not.toContain('página 2');
  });
});

describe('montarTrechosChat', () => {
  it('numera os trechos com documento e página', () => {
    expect(
      montarTrechosChat([{ documento: 'TR.pdf', pagina: 7, texto: 'Garantia de 12 meses.' }]),
    ).toBe('<trecho numero="1" documento="TR.pdf" pagina="7">\nGarantia de 12 meses.\n</trecho>');
  });
});

describe('criarModeloClaude', () => {
  function clienteFalso(resposta: Record<string, unknown>) {
    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      stop_details: null,
      usage: { input_tokens: 2_000, output_tokens: 300, cache_read_input_tokens: 0 },
      ...resposta,
    });
    return { parse, cliente: { messages: { parse } } as unknown as Anthropic };
  }

  it('pergunta ao Haiku 5.5 com esforço baixo e devolve resposta e custo', async () => {
    const { parse, cliente } = clienteFalso({
      parsed_output: { encontrou: true, resposta: 'Garantia de 12 meses.', trechosUsados: [1] },
    });

    const { resposta, uso } = await criarModeloClaude(cliente).responder('Qual a garantia?', [
      { documento: 'TR.pdf', pagina: 7, texto: 'Garantia de 12 meses.' },
    ]);

    expect(resposta.trechosUsados).toEqual([1]);
    expect(uso.custoUsd).toBeCloseTo(0.00035);
    const pedido = parse.mock.calls[0]![0];
    expect(pedido.model).toBe(MODELO_LLM);
    expect(pedido.output_config.effort).toBe('low');
    expect(pedido.messages[0].content).toContain('Pergunta: Qual a garantia?');
  });

  it('transforma uma recusa do modelo em erro claro', async () => {
    const { cliente } = clienteFalso({
      stop_reason: 'refusal',
      stop_details: { type: 'refusal', category: null, explanation: 'fora do escopo' },
      parsed_output: null,
    });
    await expect(criarModeloClaude(cliente).gerarFicha('texto')).rejects.toThrow(IaRecusou);
  });

  it('não aceita resposta cortada pelo limite de tokens', async () => {
    const { cliente } = clienteFalso({ stop_reason: 'max_tokens', parsed_output: null });
    await expect(criarModeloClaude(cliente).gerarFicha('texto')).rejects.toThrow(/incompleta/);
  });
});

describe('triagem', () => {
  it('descreve empresa e licitações numeradas, marcando itens exclusivos de ME/EPP', async () => {
    const { montarTriagem, textoDaLicitacao } = await import('./triagem.js');
    const texto = montarTriagem(
      { nome: 'Info Ltda', descricao: 'Vendemos notebooks e monitores.', mePequena: false },
      [
        {
          objeto: 'Aquisição de notebooks',
          orgao: 'Prefeitura X',
          local: 'Itu/SP',
          valorEstimado: 150000,
          itens: [{ numero: 1, descricao: 'Notebook i5 16GB', exclusivaMeEpp: true }],
        },
      ],
    );
    expect(texto).toContain('porte="média ou grande"');
    expect(texto).toContain('<licitacao numero="1" orgao="Prefeitura X" local="Itu/SP"');
    expect(texto).toContain('item 1 (exclusivo ME/EPP): Notebook i5 16GB');
    expect(textoDaLicitacao('Compra de  pneus', [{ descricao: 'Pneu 175/70' }])).toBe(
      'Compra de pneus. Itens: Pneu 175/70',
    );
  });
});
