import { DOC_CS_STAY_BRUNA_HTML } from "@/lib/docs-cliente/cs-stay-bruna";

// Diagnóstico da operação · CS Stay (Bruna Sozi), público sem login, noindex.
export const dynamic = "force-static";

export function GET() {
  return new Response(DOC_CS_STAY_BRUNA_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
