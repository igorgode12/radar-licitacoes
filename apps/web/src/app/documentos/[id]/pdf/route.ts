import { urlPdfNaApi } from '@/lib/api';

/**
 * Repassa o PDF guardado pela API, para o navegador abrir o edital no próprio site
 * (inclusive direto numa página: /documentos/12/pdf#page=7).
 */
export async function GET(_request: Request, ctx: RouteContext<'/documentos/[id]/pdf'>) {
  const { id } = await ctx.params;
  if (!/^\d+$/.test(id)) return new Response('Documento inválido', { status: 400 });

  const resposta = await fetch(urlPdfNaApi(id));
  if (!resposta.ok || !resposta.body) {
    return new Response('PDF não disponível', { status: resposta.status === 404 ? 404 : 502 });
  }
  return new Response(resposta.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': resposta.headers.get('content-disposition') ?? 'inline',
      'cache-control': 'private, max-age=3600',
    },
  });
}
