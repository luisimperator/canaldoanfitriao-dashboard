import { DECK_MAX_SUITES_HTML } from "@/lib/docs-cliente/max-suites-deck";

// Diagnóstico da Max Suites (Rafael, Roberta e Renata) em slides, público sem login, noindex.
export const dynamic = "force-static";

export function GET() {
  return new Response(DECK_MAX_SUITES_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
