import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  extrairTextoPdf,
  limparTexto,
  MODELO_LLM,
  montarTextoEdital,
  prioridade,
  removerCabecalhosRepetidos,
  type ModeloLinguagem,
  type PaginaDocumento,
} from '@radar/ai';
import {
  and,
  count,
  eq,
  gastoComIaDesde,
  inicioDoDiaBrasilia,
  schema,
  type Database,
} from '@radar/db';
import type { ProgressoAnalise } from '@radar/shared';
import { EditaisService } from '../editais/editais.service.js';
import { ARQUIVOS_DIR, DB, LIMITE_DIARIO_USD, MODELO } from '../infra.js';

const { documento, trecho, analiseEdital } = schema;

export class LimiteDiarioAtingido extends Error {
  constructor(gasto: number, limite: number) {
    super(
      `Limite diário de gasto com IA atingido (US$ ${gasto.toFixed(4)} de US$ ${limite.toFixed(2)}).`,
    );
    this.name = 'LimiteDiarioAtingido';
  }
}

/**
 * Analista: gera a ficha do edital com o LLM. Usa os PDFs que o leitor de edital
 * já baixou (fase 2), lidos por inteiro e com a página marcada, para a ficha citar
 * de onde tirou cada informação. A ficha é feita uma vez e reaproveitada.
 */
@Injectable()
export class AnalisesService {
  private readonly logger = new Logger(AnalisesService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly editais: EditaisService,
    @Inject(MODELO) private readonly modelo: ModeloLinguagem,
    @Inject(ARQUIVOS_DIR) private readonly arquivosDir: string,
    @Inject(LIMITE_DIARIO_USD) private readonly limiteDiarioUsd: number,
  ) {}

  async gerarFicha(
    licitacaoId: number,
    aoProgredir: (progresso: ProgressoAnalise) => unknown = () => undefined,
  ) {
    const gasto = await gastoComIaDesde(this.db, inicioDoDiaBrasilia());
    if (gasto >= this.limiteDiarioUsd) throw new LimiteDiarioAtingido(gasto, this.limiteDiarioUsd);

    // Sem edital lido ainda: lê agora (baixa, extrai e indexa).
    const [{ trechos } = { trechos: 0 }] = await this.db
      .select({ trechos: count() })
      .from(trecho)
      .where(eq(trecho.licitacaoId, licitacaoId));
    if (trechos === 0) {
      await aoProgredir({ etapa: 'lendo_edital' });
      await this.editais.lerEdital(licitacaoId);
    }

    await aoProgredir({ etapa: 'preparando' });

    const paginas = await this.paginasDoEdital(licitacaoId);
    if (paginas.length === 0) {
      throw new Error('Nenhum documento com texto legível: não há o que analisar.');
    }
    const { texto, parcial } = montarTextoEdital(paginas);
    await aoProgredir({ etapa: 'analisando', paginas: paginas.length });
    const { ficha, uso } = await this.modelo.gerarFicha(texto);

    const linha = {
      licitacaoId,
      ficha,
      nota: Math.max(0, Math.min(10, Math.round(ficha.nota))),
      textoParcial: parcial,
      modelo: MODELO_LLM,
      ...uso,
      criadoEm: new Date(),
    };
    await this.db
      .insert(analiseEdital)
      .values(linha)
      .onConflictDoUpdate({ target: analiseEdital.licitacaoId, set: linha });

    this.logger.log(
      `ficha da licitação ${licitacaoId}: nota ${linha.nota}, ${uso.tokensEntrada} + ${uso.tokensSaida} tokens, US$ ${uso.custoUsd}`,
    );
    return { nota: linha.nota, ...uso, textoParcial: parcial };
  }

  /** Texto por página de cada documento lido, do edital para os anexos. */
  private async paginasDoEdital(licitacaoId: number): Promise<PaginaDocumento[]> {
    const docs = await this.db
      .select()
      .from(documento)
      .where(and(eq(documento.licitacaoId, licitacaoId), eq(documento.status, 'processado')));
    docs.sort((a, b) => prioridade(a) - prioridade(b));

    const paginas: PaginaDocumento[] = [];
    for (const doc of docs) {
      if (!doc.hash) continue;
      const bytes = await readFile(join(this.arquivosDir, `${doc.hash}.pdf`)).catch(() => null);
      if (!bytes) continue;
      const pdf = await extrairTextoPdf(new Uint8Array(bytes));
      for (const p of removerCabecalhosRepetidos(pdf.paginas)) {
        paginas.push({
          documento: doc.titulo ?? `Documento ${doc.sequencial}`,
          pagina: p.pagina,
          texto: limparTexto(p.texto),
        });
      }
    }
    return paginas;
  }
}
