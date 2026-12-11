import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  detectarFormato,
  dividirEmTrechos,
  extrairTextoPdf,
  prioridade,
  vaiSerLido,
  type GeradorEmbeddings,
} from '@radar/ai';
import { and, eq, inArray, schema, type Database } from '@radar/db';
import { ArquivoGrandeDemais, ClientePncp } from '@radar/pncp';
import { ColetaService } from '../coleta/coleta.service.js';
import { ARQUIVOS_DIR, DB, EMBEDDINGS } from '../infra.js';

const { licitacao, documento, trecho } = schema;

/** No máximo esta quantidade de documentos por licitação (edital, TR e anexos principais). */
const MAXIMO_DOCUMENTOS = 8;

/** Situações que não precisam ser lidas de novo. */
const JA_RESOLVIDOS = new Set(['processado', 'sem_texto', 'nao_suportado', 'duplicado']);

export type Situacao =
  'processado' | 'sem_texto' | 'nao_suportado' | 'duplicado' | 'ignorado' | 'falhou';

export interface ResultadoEdital {
  documentos: { id: number; titulo: string | null; status: Situacao; trechos: number }[];
}

type Documento = typeof documento.$inferSelect;

/**
 * Leitor de edital: baixa os documentos de uma licitação, extrai o texto por página,
 * divide em trechos e grava cada trecho com seu embedding (busca por significado)
 * e seu índice de palavras (gerado pelo banco).
 */
@Injectable()
export class EditaisService {
  private readonly logger = new Logger(EditaisService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly pncp: ClientePncp,
    private readonly coleta: ColetaService,
    @Inject(EMBEDDINGS) private readonly embeddings: GeradorEmbeddings,
    @Inject(ARQUIVOS_DIR) private readonly arquivosDir: string,
  ) {}

  async lerEdital(licitacaoId: number): Promise<ResultadoEdital | null> {
    const [alvo] = await this.db
      .select({ detalhadoEm: licitacao.detalhadoEm })
      .from(licitacao)
      .where(eq(licitacao.id, licitacaoId));
    if (!alvo) return null;
    // A lista de documentos vem do detalhamento: se ainda não houve, faz agora.
    if (!alvo.detalhadoEm) await this.coleta.detalhar(licitacaoId);

    const documentos = await this.db
      .select()
      .from(documento)
      .where(and(eq(documento.licitacaoId, licitacaoId), eq(documento.ativo, true)));

    const lidos = documentos.filter(vaiSerLido).sort((a, b) => prioridade(a) - prioridade(b));
    const ignorados = documentos.filter((d) => !vaiSerLido(d)).map((d) => d.id);
    if (ignorados.length > 0) {
      await this.db
        .update(documento)
        .set({ status: 'ignorado' })
        .where(inArray(documento.id, ignorados));
    }

    const resultado: ResultadoEdital = { documentos: [] };
    const hashesLidos = new Set(lidos.filter((d) => d.status === 'processado').map((d) => d.hash));

    for (const doc of lidos.slice(0, MAXIMO_DOCUMENTOS)) {
      if (JA_RESOLVIDOS.has(doc.status)) continue;
      const { status, trechos } = await this.lerDocumento(doc, hashesLidos);
      resultado.documentos.push({ id: doc.id, titulo: doc.titulo, status, trechos });
    }
    return resultado;
  }

  private async lerDocumento(
    doc: Documento,
    hashesLidos: Set<string | null>,
  ): Promise<{ status: Situacao; trechos: number }> {
    await this.atualizar(doc.id, { status: 'lendo', erro: null });
    try {
      const arquivo = await this.pncp.baixarArquivo(doc.url);
      const hash = createHash('sha256').update(arquivo.bytes).digest('hex');
      const formato = detectarFormato(arquivo.bytes);
      const base = { bytes: arquivo.bytes.byteLength, hash, processadoEm: new Date() };

      // O mesmo arquivo publicado duas vezes na mesma licitação (é comum) é lido uma vez só.
      if (hashesLidos.has(hash)) {
        await this.atualizar(doc.id, { ...base, status: 'duplicado' });
        return { status: 'duplicado', trechos: 0 };
      }
      if (formato !== 'pdf') {
        const erro = `Formato ${formato.toUpperCase()} ainda não é lido (só PDF por enquanto).`;
        await this.atualizar(doc.id, { ...base, status: 'nao_suportado', erro });
        return { status: 'nao_suportado', trechos: 0 };
      }

      await this.guardarPdf(hash, arquivo.bytes);
      const pdf = await extrairTextoPdf(arquivo.bytes);
      if (pdf.escaneado) {
        const erro = 'PDF escaneado (imagem): precisa de OCR, que ainda não fazemos.';
        await this.atualizar(doc.id, {
          ...base,
          paginas: pdf.totalPaginas,
          status: 'sem_texto',
          erro,
        });
        return { status: 'sem_texto', trechos: 0 };
      }

      const pedacos = dividirEmTrechos(pdf.paginas);
      const vetores = await this.embeddings.passagens(pedacos.map((p) => p.texto));

      await this.db.transaction(async (tx) => {
        await tx.delete(trecho).where(eq(trecho.documentoId, doc.id));
        // Lotes de 200 para não estourar o limite de parâmetros do PostgreSQL.
        for (let i = 0; i < pedacos.length; i += 200) {
          await tx.insert(trecho).values(
            pedacos.slice(i, i + 200).map((p, j) => ({
              documentoId: doc.id,
              licitacaoId: doc.licitacaoId,
              pagina: p.pagina,
              ordem: p.ordem,
              texto: p.texto,
              embedding: vetores[i + j]!,
            })),
          );
        }
        await tx
          .update(documento)
          .set({ ...base, paginas: pdf.totalPaginas, status: 'processado', erro: null })
          .where(eq(documento.id, doc.id));
      });
      hashesLidos.add(hash);
      this.logger.log(
        `documento ${doc.id} lido: ${pdf.totalPaginas} páginas, ${pedacos.length} trechos`,
      );
      return { status: 'processado', trechos: pedacos.length };
    } catch (erro) {
      const grandeDemais = erro instanceof ArquivoGrandeDemais;
      const status: Situacao = grandeDemais ? 'nao_suportado' : 'falhou';
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      this.logger.warn(`documento ${doc.id} (${status}): ${mensagem}`);
      await this.atualizar(doc.id, {
        status,
        erro: mensagem.slice(0, 500),
        processadoEm: new Date(),
      });
      return { status, trechos: 0 };
    }
  }

  /** Guarda o PDF pelo hash (nome único). Escreve num temporário e renomeia: nunca fica pela metade. */
  private async guardarPdf(hash: string, bytes: Uint8Array): Promise<void> {
    const destino = join(this.arquivosDir, `${hash}.pdf`);
    if (existsSync(destino)) return;
    await mkdir(this.arquivosDir, { recursive: true });
    const temporario = `${destino}.${process.pid}.tmp`;
    await writeFile(temporario, bytes);
    await rename(temporario, destino);
  }

  private async atualizar(id: number, dados: Partial<typeof documento.$inferInsert>) {
    await this.db.update(documento).set(dados).where(eq(documento.id, id));
  }
}
