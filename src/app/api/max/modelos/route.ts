import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { canAccess } from "@/lib/access";
import { CAMPOS_ENVIO, chamarPonteMax, nomeDoAutor } from "@/lib/painel-envio";

// Modelos (templates) do número do Max pra retomar conversa com a janela de
// 24 h fechada (Fernando, 02/12: "um dropdown com algumas sugestões de
// templates, não todas, a maioria casuais pra retomar a conversa"). Quem fala
// com a Meta é a ponte do Max na VPS (rotas /painel/modelos e /painel/modelo,
// feitas pelo Foley em 02/12).
//
// GET                          → modelos que aparecem na lista
// POST {contact, modelo, idioma} → manda o modelo com o primeiro nome do cliente

export const dynamic = "force-dynamic";

// Só os casuais (prefixo max_ e o atendimento_ativo), sem os de aviso/código.
const FORA = new Set(["max_numero_novo", "max_codigo_acesso"]);
function entra(nome: string): boolean {
  return (nome.startsWith("max_") || nome === "atendimento_ativo") && !FORA.has(nome);
}

type Modelo = { nome: string; idioma: string; texto: string; variaveis: number; enviavel?: boolean };

async function acesso() {
  const access = await getAccess();
  if (!access.authed || !access.email || !canAccess("/whatsapp-max", access)) return null;
  return access;
}

export async function GET() {
  if (!(await acesso())) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  try {
    const r = await chamarPonteMax(supabase, "/painel/modelos", {});
    if (r.status !== 200) return NextResponse.json({ error: `ponte respondeu ${r.status}` }, { status: 502 });
    const modelos = ((r.body.modelos ?? []) as Modelo[])
      .filter((m) => m.enviavel !== false && entra(m.nome) && (m.variaveis ?? 0) <= 1)
      .map((m) => ({ nome: m.nome, idioma: m.idioma, texto: m.texto, variaveis: m.variaveis ?? 0 }))
      // o de retomada primeiro
      .sort((a, b) => Number(b.nome.startsWith("max_retomar")) - Number(a.nome.startsWith("max_retomar")) || a.nome.localeCompare(b.nome));
    return NextResponse.json({ modelos });
  } catch (e) {
    return NextResponse.json({ error: `ponte do Max fora do ar: ${e instanceof Error ? e.message : String(e)}` }, { status: 502 });
  }
}

function primeiroNome(nome: string | null | undefined): string {
  const p = String(nome ?? "").trim().split(/\s+/)[0] ?? "";
  if (!p || /\d/.test(p)) return "tudo bem";
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

export async function POST(req: NextRequest) {
  const access = await acesso();
  if (!access) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });

  const body = (await req.json().catch(() => null)) as { contact?: string; modelo?: string; idioma?: string } | null;
  const contact = body?.contact ?? "";
  const modelo = String(body?.modelo ?? "");
  const idioma = String(body?.idioma ?? "pt_BR");
  if (!/^[0-9a-f-]{36}$/i.test(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  if (!entra(modelo)) return NextResponse.json({ error: "Modelo fora da lista." }, { status: 400 });

  const { data: contato } = await supabase.from("max_contacts").select("id, phone, name").eq("id", contact).maybeSingle();
  const telefone = String(contato?.phone ?? "").replace(/\D/g, "");
  if (!telefone) return NextResponse.json({ error: "Conversa sem telefone." }, { status: 404 });

  const autor_nome = nomeDoAutor(access.email!);
  const { data: envio, error } = await supabase
    .from("painel_envios")
    .insert({ agente: "max", contact_id: contact, telefone, texto: `[modelo ${modelo}]`, autor_email: access.email, autor_nome })
    .select("id")
    .single();
  if (error || !envio) return NextResponse.json({ error: error?.message ?? "não gravou" }, { status: 500 });

  let status: "enviado" | "erro" = "erro";
  let detalhe: string | null = null;
  let wamid: string | null = null;
  let texto: string | null = null;
  try {
    const r = await chamarPonteMax(supabase, "/painel/modelo", {
      id: envio.id,
      telefone,
      modelo,
      idioma,
      variaveis: [primeiroNome(contato?.name)],
      autor_nome,
      autor_email: access.email,
      nome: contato?.name ?? null,
    });
    if (r.status === 200 && r.body.ok) {
      status = "enviado";
      wamid = (r.body.wamid as string) ?? null;
      texto = (r.body.texto as string) ?? null;
    } else {
      detalhe = `não saiu (${r.status}${r.body.detalhe ? `: ${String(r.body.detalhe)}` : r.body.erro ? `: ${String(r.body.erro)}` : ""})`.slice(0, 300);
    }
  } catch (e) {
    detalhe = `ponte do Max fora do ar: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
  }
  const { data: final } = await supabase
    .from("painel_envios")
    .update({
      status,
      detalhe,
      wamid,
      ...(texto ? { texto } : {}),
      enviado_em: status === "enviado" ? new Date().toISOString() : null,
    })
    .eq("id", envio.id)
    .select(CAMPOS_ENVIO)
    .single();
  return NextResponse.json({ envio: final }, { status: status === "enviado" ? 200 : 422 });
}
