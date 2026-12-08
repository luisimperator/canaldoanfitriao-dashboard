import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Conversions API do Meta: manda a COMPRA do Max IA (produto Eduzz 3152952)
// pro pixel do Canal do Anfitrião, pra a Meta saber quem comprou (Fernando,
// 05/12: "Conserte tudo", proposta de medição da análise dos leads do Max).
//
// Liga/desliga por variável de ambiente (Vercel), sem novo deploy:
//   META_CAPI_MODO = "desligado" (padrão) | "registro" | "teste" | "ligado"
//     registro: só grava em webhook_log (source='meta_capi') o que mandaria, sem enviar
//     teste:    envia com META_CAPI_TEST_CODE (aba "Eventos de teste" do Events Manager)
//     ligado:   envia de verdade
//   META_CAPI_TOKEN  = token de usuário do sistema com acesso ao pixel
//   META_CAPI_PIXEL  = id do pixel (padrão 809047156423185)
//
// Sem duplicar: event_id = "eduzz-<fatura>" (a Meta deduplica por event_id +
// event_name) e, antes de enviar, confere em webhook_log se essa fatura já foi
// enviada com sucesso (a Eduzz reenvia webhook).

const PRODUTO_MAX_IA = "3152952";
const VALOR_MAX_IA = 990;
const GRAPH = "https://graph.facebook.com/v21.0";

type Dados = Record<string, unknown> & {
  id?: unknown;
  paidAt?: unknown;
  items?: unknown;
  buyer?: Record<string, unknown> | null;
  student?: Record<string, unknown> | null;
};

const sha = (v: string) => createHash("sha256").update(v).digest("hex");

function norm(v: unknown): string {
  return String(v ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .split("")
    .filter((c) => {
      const code = c.charCodeAt(0);
      return code < 0x300 || code > 0x36f;
    })
    .join("");
}

// Telefone no formato que o Meta pede: só dígitos, com DDI (55 no Brasil).
function telefone(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length === 10 || d.length === 11) return "55" + d;
  return d;
}

export function ehCompraMaxIa(data: Dados): boolean {
  const itens = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  return itens.some((i) => String(i.productId ?? "") === PRODUTO_MAX_IA);
}

export function montarEventoCompraMax(data: Dados, invoiceId: string) {
  const b = (data.buyer ?? data.student ?? {}) as Record<string, unknown>;
  const end = (b.address ?? {}) as Record<string, unknown>;
  const nome = norm(b.name).split(/\s+/).filter(Boolean);
  const ud: Record<string, string[]> = {};
  const add = (k: string, v: string | null | undefined) => {
    if (v) ud[k] = [sha(v)];
  };
  add("em", norm(b.email) || null);
  add("ph", telefone(b.cellphone ?? b.phone ?? b.phone2));
  add("fn", nome[0] ?? null);
  add("ln", nome.length > 1 ? nome[nome.length - 1] : null);
  add("ct", norm(end.city).replace(/[^a-z]/g, "") || null);
  add("st", norm(end.state).replace(/[^a-z]/g, "").slice(0, 2) || null);
  add("zp", String(end.zipCode ?? "").replace(/\D/g, "") || null);
  add("country", "br");
  add("external_id", norm(b.email) || null);
  const pago = Date.parse(String(data.paidAt ?? ""));
  const agora = Math.floor(Date.now() / 1000);
  // O Meta recusa event_time no futuro ou com mais de 7 dias.
  let t = isNaN(pago) ? agora : Math.floor(pago / 1000);
  if (t > agora || agora - t > 6 * 86400) t = agora;
  return {
    event_name: "Purchase",
    event_time: t,
    event_id: `eduzz-${invoiceId}`,
    action_source: "website",
    event_source_url: "https://link.canaldoanfitriao.com.br/max-ia",
    user_data: ud,
    custom_data: {
      currency: "BRL",
      value: VALOR_MAX_IA,
      content_ids: [PRODUTO_MAX_IA],
      content_name: "Max IA",
      content_type: "product",
      order_id: invoiceId,
    },
  };
}

export async function enviarCompraMaxMeta(
  supabase: SupabaseClient,
  data: Dados,
  invoiceId: string
): Promise<void> {
  const modo = (process.env.META_CAPI_MODO ?? "desligado").toLowerCase();
  if (modo === "desligado" || !invoiceId || !ehCompraMaxIa(data)) return;
  const nota = `Purchase eduzz-${invoiceId}`;
  const { data: ja } = await supabase
    .from("webhook_log")
    .select("id")
    .eq("source", "meta_capi")
    .eq("note", nota)
    .eq("etapa", "enviado")
    .limit(1);
  if (ja && ja.length) return;

  const evento = montarEventoCompraMax(data, invoiceId);
  const pixel = process.env.META_CAPI_PIXEL || "809047156423185";
  const token = process.env.META_CAPI_TOKEN;
  if (modo === "registro" || !token) {
    await supabase.from("webhook_log").insert({
      source: "meta_capi",
      note: nota,
      etapa: token ? "registro" : "sem token",
      body: { modo, pixel, evento },
    });
    return;
  }
  const corpo: Record<string, unknown> = { data: [evento] };
  if (modo === "teste" && process.env.META_CAPI_TEST_CODE) corpo.test_event_code = process.env.META_CAPI_TEST_CODE;
  let resp: unknown = null;
  let ok = false;
  try {
    const r = await fetch(`${GRAPH}/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    resp = await r.json().catch(() => null);
    ok = r.ok && Number((resp as { events_received?: number } | null)?.events_received ?? 0) > 0;
  } catch (e) {
    resp = { erro: e instanceof Error ? e.message : String(e) };
  }
  await supabase.from("webhook_log").insert({
    source: "meta_capi",
    note: nota,
    // Teste não conta como enviado: quando ligar de verdade, a fatura ainda vai.
    etapa: ok ? (modo === "ligado" ? "enviado" : "teste ok") : "erro",
    pendente: !ok,
    body: { modo, pixel, evento, resposta: resp },
  });
}
