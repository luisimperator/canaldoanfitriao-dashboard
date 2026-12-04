import { ROTEIRO_DIAGNOSTICO_001_BRUNA_HTML } from "@/lib/roteiros/diagnostico-001-bruna";

// Roteiro especial da call de Diagnóstico 001 (Bruna Sozi, CS Stay). Fica atrás do login do
// painel: não tem exceção no proxy.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(ROTEIRO_DIAGNOSTICO_001_BRUNA_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
