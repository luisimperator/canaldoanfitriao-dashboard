import { ROTEIRO_DIAGNOSTICO_006_SANARA_HTML } from "@/lib/roteiros/diagnostico-006-sanara";

// Roteiro especial da call de Diagnóstico 006 (Sanara Pezzorgna, Peruíbe/SP). Fica atrás do login do
// painel: não tem exceção no proxy.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(ROTEIRO_DIAGNOSTICO_006_SANARA_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
