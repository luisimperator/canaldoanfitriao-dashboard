import { DECK_CS_STAY_BRUNA_HTML } from "@/lib/docs-cliente/cs-stay-bruna-deck";

// Diagnóstico da operação · CS Stay (Bruna Sozi) em slides, público sem login, noindex.
export const dynamic = "force-static";

export function GET() {
  return new Response(DECK_CS_STAY_BRUNA_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
