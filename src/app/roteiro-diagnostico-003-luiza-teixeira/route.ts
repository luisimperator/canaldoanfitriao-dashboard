import { ROTEIRO_DIAGNOSTICO_003_LUIZA_HTML } from "@/lib/roteiros/diagnostico-003-luiza";

// Roteiro especial da call de Diagnóstico 003 (Luiza Teixeira, Viçosa/MG). Fica atrás do login do
// painel: não tem exceção no proxy.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(ROTEIRO_DIAGNOSTICO_003_LUIZA_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
