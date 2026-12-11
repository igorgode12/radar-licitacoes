/**
 * Implementação real do ModeloLinguagem com a API do Claude (SDK oficial da Anthropic).
 * Usa saída estruturada (o modelo é obrigado a seguir o esquema da ficha) e
 * esforço baixo: extrair dados de um texto não precisa de raciocínio longo,
 * e menos raciocínio = menos tokens = menos custo.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  calcularCusto,
  fichaSchema,
  IaNaoConfigurada,
  IaRecusou,
  MODELO_LLM,
  montarTrechosChat,
  respostaSchema,
  SISTEMA_CHAT,
  SISTEMA_FICHA,
  type ModeloLinguagem,
} from './analista.js';
import { montarTriagem, SISTEMA_TRIAGEM, triagemSchema, type Triagem } from './triagem.js';

export function criarModeloClaude(cliente: Anthropic = new Anthropic()): ModeloLinguagem {
  async function chamar<T>(
    sistema: string,
    conteudo: string,
    formato: ReturnType<typeof zodOutputFormat>,
    maxTokens: number,
  ) {
    const resposta = await cliente.messages.parse({
      model: MODELO_LLM,
      max_tokens: maxTokens,
      system: sistema,
      messages: [{ role: 'user', content: conteudo }],
      output_config: { effort: 'low', format: formato },
    });
    if (resposta.stop_reason === 'refusal') {
      throw new IaRecusou(resposta.stop_details?.explanation ?? null);
    }
    if (resposta.stop_reason === 'max_tokens' || !resposta.parsed_output) {
      throw new Error(`Resposta incompleta do modelo (stop_reason: ${resposta.stop_reason}).`);
    }
    const uso = calcularCusto(
      resposta.usage.input_tokens +
        (resposta.usage.cache_read_input_tokens ?? 0) +
        (resposta.usage.cache_creation_input_tokens ?? 0),
      resposta.usage.output_tokens,
    );
    return { dados: resposta.parsed_output as T, uso };
  }

  return {
    async gerarFicha(textoEdital) {
      const { dados, uso } = await chamar<import('./analista.js').Ficha>(
        SISTEMA_FICHA,
        `<edital>\n${textoEdital}\n</edital>\n\nPreencha a ficha deste edital.`,
        zodOutputFormat(fichaSchema),
        16_000,
      );
      return { ficha: dados, uso };
    },

    async triar(empresa, licitacoes) {
      const { dados, uso } = await chamar<Triagem>(
        SISTEMA_TRIAGEM,
        montarTriagem(empresa, licitacoes),
        zodOutputFormat(triagemSchema),
        8_000,
      );
      return { triagem: dados, uso };
    },

    async responder(pergunta, trechos) {
      const { dados, uso } = await chamar<import('./analista.js').Resposta>(
        SISTEMA_CHAT,
        `${montarTrechosChat(trechos)}\n\nPergunta: ${pergunta}`,
        zodOutputFormat(respostaSchema),
        4_000,
      );
      return { resposta: dados, uso };
    },
  };
}

/** Modelo real quando há chave; senão, um que explica como ligar a IA. */
export function criarModelo(apiKey: string | undefined): ModeloLinguagem {
  if (apiKey) return criarModeloClaude(new Anthropic({ apiKey }));
  const desligado = () => Promise.reject(new IaNaoConfigurada());
  return { gerarFicha: desligado, responder: desligado, triar: desligado };
}
