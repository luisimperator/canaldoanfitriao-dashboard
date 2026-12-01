import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { canAccess } from "@/lib/access";

// Nota pro Max (aba /whatsapp-max): quem está logado no painel deixa uma nota
// interna numa conversa. A nota nunca vai pro cliente: a ponte do número novo
// na VPS do Max lê as pendentes (tabela max_notas) e entrega na conversa do
// Max como mensagem interna da equipe.
//
// GET  ?contact=ID                       → notas da conversa (mais antigas primeiro)
// POST {contact, tipo, texto}            → grava a nota (status pendente)

export const dynamic = "force-dynamic";

const TIPOS = ["agir", "contexto", "elogio", "correcao"] as const;
type Tipo = (typeof TIPOS)[number];
const MAX_TEXTO = 4000;
const CAMPOS = "id, tipo, texto, autor, status, detalhe, resposta, created_at, entregue_em, respondido_em";

async function acesso() {
  const access = await getAccess();
  if (!access.authed || !access.email || !canAccess("/whatsapp-max", access)) return null;
  return access;
}

export async function GET(req: NextRequest) {
  if (!(await acesso())) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const contact = req.nextUrl.searchParams.get("contact") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  const { data, error } = await supabase
    .from("max_notas")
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
  if (!/^[0-9a-f-]{36}$/i.test(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  if (!TIPOS.includes(tipo)) return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
  if (!texto) return NextResponse.json({ error: "Escreva a nota." }, { status: 400 });
  if (texto.length > MAX_TEXTO) return NextResponse.json({ error: `Nota muito longa (máx. ${MAX_TEXTO}).` }, { status: 400 });

  const { data: contato } = await supabase.from("max_contacts").select("id, phone").eq("id", contact).maybeSingle();
  if (!contato?.phone) return NextResponse.json({ error: "Conversa sem telefone." }, { status: 404 });

  const { data, error } = await supabase
    .from("max_notas")
    .insert({ contact_id: contato.id, telefone: String(contato.phone).replace(/\D/g, ""), tipo, texto, autor: access.email })
    .select(CAMPOS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ nota: data });
}
