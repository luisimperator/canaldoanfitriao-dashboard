import { DECK_MATHEUS_MELO_GIGANTES_HTML } from "@/lib/docs-cliente/matheus-melo-gigantes-deck";

// Diagnóstico do Matheus de Melo (Sul da Ilha) vendendo o Gigantes da Temporada, público sem login, noindex.
export const dynamic = "force-static";

export function GET() {
  return new Response(DECK_MATHEUS_MELO_GIGANTES_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
