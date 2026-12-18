// Jornada pós-compra no WhatsApp do Max (onb-gigantes-vmoacxpq), público sem login, noindex.
// O HTML fica no bucket público do Supabase (pub/onb-gigantes-vmoacxpq/deck.txt); atualizar = reenviar o deck.txt, sem deploy.
export const dynamic = "force-dynamic";

const URL_DECK = "https://xajrfrqpdxxkoogcyodw.supabase.co/storage/v1/object/public/pub/onb-gigantes-vmoacxpq/deck.txt";

export async function GET() {
  const r = await fetch(`${URL_DECK}?v=${Date.now()}`, { cache: "no-store" }).catch(() => null);
  if (!r || !r.ok) {
    return new Response("Página indisponível agora. Recarregue.", {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(await r.text(), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}
