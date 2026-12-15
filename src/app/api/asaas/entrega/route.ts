import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";

// Ações da tela Entrega Asaas (exige sessão). A entrega em si é feita pelo
// robô do Foley (fora do painel), que lê asaas_entrega_config e grava em
// asaas_entregas. Aqui só:
//   acao "varredura": pede uma varredura (o robô roda na próxima rodada)
//   acao "marcar":    o time já liberou o acesso à mão: marca "entregue"
//                     (o robô não sobrescreve linha marcada à mão)
//   acao "modo":      liga/desliga o modo teste (só admin)
export async function POST(req: NextRequest) {
  const access = await getAccess();
  if (!access.authed) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const body = (await req.json().catch(() => ({}))) as { acao?: string; compra_id?: string; modo_teste?: boolean };
  const por = access.email ?? "painel";
  const agora = new Date().toISOString();

  if (body.acao === "varredura") {
    const { error } = await supabase
      .from("asaas_entrega_config")
      .update({ varredura_pedida_em: agora, varredura_pedida_por: por, atualizado_em: agora })
      .eq("id", 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, mensagem: "Varredura pedida: o robô roda na próxima rodada." });
  }

  if (body.acao === "marcar") {
    if (!body.compra_id) return NextResponse.json({ error: "compra_id é obrigatório." }, { status: 400 });
    const { data, error } = await supabase
      .from("asaas_entregas")
      .update({ status: "entregue", detalhe: `marcado à mão no painel por ${por}`, marcado_por: por, entregue_em: agora, atualizado_em: agora })
      .eq("compra_id", body.compra_id)
      .in("status", ["simulado", "pendente", "sem_conta", "erro", "conferir"])
      .select("compra_id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data?.length) return NextResponse.json({ error: "Compra não encontrada ou já fechada." }, { status: 404 });
    return NextResponse.json({ ok: true, mensagem: "Marcado como entregue." });
  }

  if (body.acao === "modo") {
    if (!access.isAdmin) return NextResponse.json({ error: "Só admin muda o modo teste." }, { status: 403 });
    if (typeof body.modo_teste !== "boolean") return NextResponse.json({ error: "modo_teste é obrigatório." }, { status: 400 });
    const { error } = await supabase
      .from("asaas_entrega_config")
      .update({ modo_teste: body.modo_teste, atualizado_em: agora })
      .eq("id", 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, mensagem: body.modo_teste ? "Modo teste ligado." : "Modo teste desligado." });
  }

  return NextResponse.json({ error: "acao inválida." }, { status: 400 });
}
