import { DECK_MAURO_LUIZA_HTML } from "@/lib/docs-cliente/mauro-luiza-deck";

// Diagnóstico de Mauro, Luiza e Vinícius (Viçosa/MG) + Gigantes e Mentoria Alfaiate, público sem login, noindex.
export const dynamic = "force-static";

export function GET() {
  return new Response(DECK_MAURO_LUIZA_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
