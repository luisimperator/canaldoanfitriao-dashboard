import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";

// Invoices de patrocínio em dólar (provisao_entradas_previstas, 0195):
// POST cadastra {cliente, invoice, valorUsd, dataEnvio, prazoDias | dataInformada};
// PATCH marca como recebida {id, recebidoEm, recebidoBrl};
// DELETE ?id= apaga uma invoice ainda em aberto (cadastro errado).
// Mexe no caixa projetado e na distribuição: invalida o cache da Provisão.

const DATA = /^\d{4}-\d{2}-\d{2}$/;

// Cliente admin, ou a resposta de erro pronta.
async function preparar() {
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  const access = await getAccess();
  if (!access.authed) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  return supabase;
}

function pronto() {
  // expire: 0 = a Provisão e a distribuição leem fresco na próxima abertura
  revalidateTag("provisao", { expire: 0 });
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const cliente = String(body?.cliente ?? "").trim();
  const invoice = String(body?.invoice ?? "").trim();
  const valorUsd = Number(body?.valorUsd);
  const dataEnvio = String(body?.dataEnvio ?? "");
  const prazoRaw = body?.prazoDias;
  const prazoDias = prazoRaw == null || prazoRaw === "" ? null : Number(prazoRaw);
  const dataInformada = body?.dataInformada ? String(body.dataInformada) : null;

  if (!cliente || cliente.length > 80) {
    return NextResponse.json({ error: "Informe o cliente (ex.: PriceLabs)." }, { status: 400 });
  }
  if (!invoice || invoice.length > 40) {
    return NextResponse.json({ error: "Informe o número da invoice (ex.: 12M-004)." }, { status: 400 });
  }
  if (!Number.isFinite(valorUsd) || valorUsd <= 0 || valorUsd > 10_000_000) {
    return NextResponse.json({ error: "Informe o valor em dólar." }, { status: 400 });
  }
  if (!DATA.test(dataEnvio)) {
    return NextResponse.json({ error: "Informe a data do e-mail de envio." }, { status: 400 });
  }
  if (dataInformada != null && !DATA.test(dataInformada)) {
    return NextResponse.json({ error: "Data informada inválida." }, { status: 400 });
  }
  if (dataInformada == null && (prazoDias == null || !Number.isInteger(prazoDias) || prazoDias < 0 || prazoDias > 365)) {
    return NextResponse.json(
      { error: "Informe o prazo em dias ou a data de pagamento que o cliente informou." },
      { status: 400 }
    );
  }

  const supabase = await preparar();
  if (supabase instanceof NextResponse) return supabase;
  const { error } = await supabase.rpc("patrocinio_cadastrar", {
    p_cliente: cliente,
    p_invoice: invoice,
    p_valor_usd: valorUsd,
    p_data_envio: dataEnvio,
    p_prazo_dias: dataInformada ? null : prazoDias,
    p_data_informada: dataInformada,
  });
  if (error) {
    const dup = error.code === "23505" || /duplicate key/i.test(error.message);
    return NextResponse.json(
      { error: dup ? `A invoice ${invoice} já está cadastrada.` : error.message },
      { status: dup ? 409 : 500 }
    );
  }
  return pronto();
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  const recebidoEm = String(body?.recebidoEm ?? "");
  const recebidoBrl = Number(body?.recebidoBrl);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Informe a invoice." }, { status: 400 });
  }
  if (!DATA.test(recebidoEm)) {
    return NextResponse.json({ error: "Informe o dia em que caiu no Inter." }, { status: 400 });
  }
  if (!Number.isFinite(recebidoBrl) || recebidoBrl <= 0 || recebidoBrl > 100_000_000) {
    return NextResponse.json({ error: "Informe quanto caiu no Inter, em reais." }, { status: 400 });
  }

  const supabase = await preparar();
  if (supabase instanceof NextResponse) return supabase;
  const { data, error } = await supabase
    .from("provisao_entradas_previstas")
    .update({ status: "recebida", recebido_em: recebidoEm, recebido_brl: recebidoBrl })
    .eq("id", id)
    .eq("status", "prevista")
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) {
    return NextResponse.json({ error: "Essa invoice não está mais em aberto." }, { status: 409 });
  }
  return pronto();
}

export async function DELETE(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Informe o id." }, { status: 400 });
  }
  const supabase = await preparar();
  if (supabase instanceof NextResponse) return supabase;
  const { error } = await supabase
    .from("provisao_entradas_previstas")
    .delete()
    .eq("id", id)
    .eq("status", "prevista");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return pronto();
}
