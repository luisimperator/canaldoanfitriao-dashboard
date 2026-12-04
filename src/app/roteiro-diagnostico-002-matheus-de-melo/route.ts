import { ROTEIRO_DIAGNOSTICO_002_MATHEUS_HTML } from "@/lib/roteiros/diagnostico-002-matheus";

// Roteiro especial da call de Diagnóstico 002 (Matheus de Melo, Florianópolis). Fica atrás do login do
// painel: não tem exceção no proxy.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(ROTEIRO_DIAGNOSTICO_002_MATHEUS_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
