import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { canAccess } from "@/lib/access";

// Nota pro Téo (aba /whatsapp-teo): quem está logado no painel deixa uma nota
// interna numa conversa do Téo. A nota nunca vai pro lead: o sync do Téo
// (/api/sync/teo, a cada minuto) lê as pendentes (tabela teo_notas) e usa como
// instrução interna da equipe. Mesmo padrão da nota pro Max (/api/max/notas).
//
// GET  ?contact=ID                       → notas da conversa (mais antigas primeiro)
// POST {contact, tipo, texto}            → grava a nota (status pendente)

export const dynamic = "force-dynamic";

const TIPOS = ["agir", "contexto", "elogio", "correcao"] as const;
type Tipo = (typeof TIPOS)[number];
const MAX_TEXTO = 4000;
const CAMPOS = "id, tipo, texto, autor, status, detalhe, resposta, created_at, entregue_em, respondido_em";
const CONTATO = /^[A-Za-z0-9-]{8,64}$/;

async function acesso() {
  const access = await getAccess();
  if (!access.authed || !access.email || !canAccess("/whatsapp-teo", access)) return null;
  return access;
}

export async function GET(req: NextRequest) {
  if (!(await acesso())) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const contact = req.nextUrl.searchParams.get("contact") ?? "";
  if (!CONTATO.test(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  const { data, error } = await supabase
    .from("teo_notas")
    .select(CAMPOS)
    .eq("contact_id", contact)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ notas: data ?? [] });
}

export async function POST(req: NextRequest) {
  const access = await acesso();
  if (!access) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });

  const body = (await req.json().catch(() => null)) as { contact?: string; tipo?: string; texto?: string } | null;
  const contact = body?.contact ?? "";
  const tipo = body?.tipo as Tipo;
  const texto = (body?.texto ?? "").trim();
  if (!CONTATO.test(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  if (!TIPOS.includes(tipo)) return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
  if (!texto) return NextResponse.json({ error: "Escreva a nota." }, { status: 400 });
  if (texto.length > MAX_TEXTO) return NextResponse.json({ error: `Nota muito longa (máx. ${MAX_TEXTO}).` }, { status: 400 });

  const { data: conversa } = await supabase
    .from("teo_conversas")
    .select("contact_id, telefone")
    .eq("contact_id", contact)
    .maybeSingle();
  if (!conversa) return NextResponse.json({ error: "Essa conversa não é do Téo." }, { status: 404 });

  const { data, error } = await supabase
    .from("teo_notas")
    .insert({
      contact_id: conversa.contact_id,
      telefone: conversa.telefone ? String(conversa.telefone).replace(/\D/g, "") : null,
      tipo,
      texto,
      autor: access.email,
    })
    .select(CAMPOS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ nota: data });
}
