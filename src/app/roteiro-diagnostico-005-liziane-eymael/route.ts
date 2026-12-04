import { ROTEIRO_DIAGNOSTICO_005_LIZIANE_HTML } from "@/lib/roteiros/diagnostico-005-liziane";

// Roteiro especial da call de Diagnóstico 005 (Liziane Eymael, Guararema/SP). Fica atrás do login do
// painel: não tem exceção no proxy.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(ROTEIRO_DIAGNOSTICO_005_LIZIANE_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
