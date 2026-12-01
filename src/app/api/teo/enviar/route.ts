import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { canAccess } from "@/lib/access";
import { enviarTexto, historico } from "@/lib/teo";
import { CAMPOS_ENVIO, MAX_TEXTO_ENVIO, nomeDoAutor } from "@/lib/painel-envio";

// Envio direto pro cliente na aba /whatsapp-teo (Fernando, 30/11 23h4x).
// Quem está logado (com acesso à aba) escreve; sai pela mesma rota do Unnichat
// que o Téo usa (POST /meta/messages, função teo_unnichat do banco). Fica em
// painel_envios (quem, quando, o quê) e em teo_conversas como mensagem humana
// (humano_envio_em / humano_envio_autor).
//
// GET  ?contact=ID[&janela=1] → envios da conversa (+ janela de 24 h pelo
//                               histórico do Unnichat, a mesma conta do Téo)
// POST {contact, texto}       → manda (só texto; fora da janela não sai)

export const dynamic = "force-dynamic";

// Mesma folga do Téo (sync/teo: JANELA_MS = 23,5 h).
const JANELA_MS = 23.5 * 3600_000;
const TZ = "America/Sao_Paulo";

async function acesso() {
  const access = await getAccess();
  if (!access.authed || !access.email || !canAccess("/whatsapp-teo", access)) return null;
  return access;
}

function contatoOk(c: string) {
  return /^[A-Za-z0-9-]{8,64}$/.test(c);
}

function quando(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

async function janelaDe(supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>, contact: string) {
  const msgs = await historico(supabase, contact);
  const doLead = msgs.filter((m) => m.senderBy === "contact");
  const ultima = doLead[doLead.length - 1]?.date ?? null;
  const aberta = !!ultima && Date.now() - new Date(ultima).getTime() < JANELA_MS;
  return { aberta, ultima: quando(ultima) };
}

export async function GET(req: NextRequest) {
  if (!(await acesso())) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const contact = req.nextUrl.searchParams.get("contact") ?? "";
  if (!contatoOk(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });

  const { data: envios } = await supabase
    .from("painel_envios")
    .select(CAMPOS_ENVIO)
    .eq("agente", "teo")
    .eq("contact_id", contact)
    .order("created_at")
    .limit(500);
  let janela: { aberta: boolean; ultima: string | null; erro?: string } = { aberta: false, ultima: null };
  if (req.nextUrl.searchParams.get("janela") === "1") {
    try {
      janela = await janelaDe(supabase, contact);
    } catch (e) {
      janela = { aberta: false, ultima: null, erro: e instanceof Error ? e.message : String(e) };
    }
  }
  return NextResponse.json({ envios: envios ?? [], janela });
}

export async function POST(req: NextRequest) {
  const access = await acesso();
  if (!access) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });

  const body = (await req.json().catch(() => null)) as { contact?: string; texto?: string } | null;
  const contact = body?.contact ?? "";
  const texto = (body?.texto ?? "").trim();
  if (!contatoOk(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  if (!texto) return NextResponse.json({ error: "Escreva a mensagem." }, { status: 400 });
  if (texto.length > MAX_TEXTO_ENVIO) return NextResponse.json({ error: `Mensagem muito longa (máx. ${MAX_TEXTO_ENVIO}).` }, { status: 400 });

  const { data: conversa } = await supabase.from("teo_conversas").select("contact_id, telefone").eq("contact_id", contact).maybeSingle();
  const telefone = String(conversa?.telefone ?? "").replace(/\D/g, "");
  if (!conversa || !telefone) return NextResponse.json({ error: "Conversa sem telefone." }, { status: 404 });

  const autor_nome = nomeDoAutor(access.email!);
  const { data: envio, error } = await supabase
    .from("painel_envios")
    .insert({ agente: "teo", contact_id: contact, telefone, texto, autor_email: access.email, autor_nome })
    .select("id")
    .single();
  if (error || !envio) return NextResponse.json({ error: error?.message ?? "não gravou" }, { status: 500 });

  let status: "enviado" | "fora_janela" | "erro" = "erro";
  let detalhe: string | null = null;
  try {
    const j = await janelaDe(supabase, contact);
    if (!j.aberta) {
      status = "fora_janela";
      detalhe = `a última mensagem do cliente foi ${j.ultima ? `em ${j.ultima}` : "há mais de 24 h"}; fora das 24 h o WhatsApp não deixa mandar texto livre`;
    } else {
      await enviarTexto(supabase, telefone, texto);
      status = "enviado";
    }
  } catch (e) {
    detalhe = (e instanceof Error ? e.message : String(e)).slice(0, 300);
  }
  const agora = new Date().toISOString();
  const { data: final } = await supabase
    .from("painel_envios")
    .update({ status, detalhe, enviado_em: status === "enviado" ? agora : null })
    .eq("id", envio.id)
    .select(CAMPOS_ENVIO)
    .single();
  if (status === "enviado") {
    await supabase
      .from("teo_conversas")
      .update({ humano_envio_em: agora, humano_envio_autor: autor_nome, atualizado_em: agora })
      .eq("contact_id", contact);
  }
  return NextResponse.json({ envio: final }, { status: status === "enviado" ? 200 : 422 });
}
