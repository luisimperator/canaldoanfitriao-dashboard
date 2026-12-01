import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

// Saldo e previsão da TMB (migração 0170; Fernando, 01/12: "o Foley pode
// atualizar pra vocês o que vcs quiserem num cron diário"). A API da TMB só
// tem /api/pedidos — sem saldo, extrato nem repasse —, então o Foley lê o
// painel da TMB uma vez por dia e manda o retrato aqui. Com retrato de até
// 36 h, a Provisão usa saldo + previsão no lugar da média dos saques.
//
// Authorization: Bearer <FOLEY_API_TOKEN>
// POST /api/foley/tmb
//   { "saldo_disponivel": 12345.67,          // pronto pra saque agora (obrigatório)
//     "saldo_a_liberar": 2345.00,            // opcional, só registro
//     "previsao": [{ "data": "2026-12-10", "valor": 1234.56 }, ...],  // repasses futuros por dia
//     "saques": [{ "data": "2026-11-23", "valor": 1966.89 }, ...],    // opcional, histórico
//     "observacao": "opcional" }
//   Valores líquidos (o que cai pra nós). Resposta: { ok, id, dias_de_previsao, previsao_total }.
// GET /api/foley/tmb   últimos 10 retratos

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function autorizado(req: NextRequest): boolean {
  const token = process.env.FOLEY_API_TOKEN;
  return Boolean(token) && req.headers.get("authorization") === `Bearer ${token}`;
}

export async function POST(req: NextRequest) {
  try {
    if (!autorizado(req)) return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ ok: false, erro: "banco não configurado" }, { status: 500 });
    let corpo: unknown;
    try {
      corpo = await req.json();
    } catch {
      return NextResponse.json({ ok: false, erro: "JSON inválido" }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("tmb_saldo_registrar", { p: corpo ?? {} });
    if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
    const r = data as { ok?: boolean } | null;
    return NextResponse.json(r ?? { ok: false, erro: "sem resposta" }, { status: r?.ok ? 200 : 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: String(e).slice(0, 300) }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    if (!autorizado(req)) return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });
    const supabase = getSupabaseAdmin();
    if (!supabase) return NextResponse.json({ ok: false, erro: "banco não configurado" }, { status: 500 });
    const { data, error } = await supabase
      .from("tmb_saldo")
      .select("id, criado_em, saldo_disponivel, saldo_a_liberar, previsao, saques, observacao")
      .order("criado_em", { ascending: false })
      .limit(10);
    if (error) return NextResponse.json({ ok: false, erro: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, retratos: data ?? [] });
  } catch (e) {
    return NextResponse.json({ ok: false, erro: String(e).slice(0, 300) }, { status: 500 });
  }
}
