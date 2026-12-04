import { ROTEIRO_DIAGNOSTICO_004_RAFAEL_HTML } from "@/lib/roteiros/diagnostico-004-rafael";

// Roteiro especial da call de Diagnóstico 004 (Rafael Pereira de Andrade, São Paulo/SP). Fica atrás do login do
// painel: não tem exceção no proxy.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(ROTEIRO_DIAGNOSTICO_004_RAFAEL_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
