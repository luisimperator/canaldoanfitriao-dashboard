import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { canAccess } from "@/lib/access";
import { CAMPOS_ENVIO, MAX_TEXTO_ENVIO, chamarPonteMax, nomeDoAutor } from "@/lib/painel-envio";

// Envio direto pro cliente na aba /whatsapp-max (Fernando, 30/11 23h4x).
// Quem está logado (com acesso à aba) escreve; o painel chama a ponte da API
// oficial do Max na VPS, que manda pelo número do Max (93619-5525) e põe a
// mensagem na sessão do Max como "enviada pela equipe", pra ele não repetir.
//
// GET  ?contact=ID          → janela de 24 h (a ponte sabe a última mensagem
//                             do cliente) + envios da conversa
// POST {contact, texto}     → manda (só texto; fora da janela não sai)

export const dynamic = "force-dynamic";

async function acesso() {
  const access = await getAccess();
  if (!access.authed || !access.email || !canAccess("/whatsapp-max", access)) return null;
  return access;
}

function contatoOk(c: string) {
  return /^[0-9a-f-]{36}$/i.test(c);
}

export async function GET(req: NextRequest) {
  if (!(await acesso())) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const contact = req.nextUrl.searchParams.get("contact") ?? "";
  if (!contatoOk(contact)) return NextResponse.json({ error: "Contato inválido." }, { status: 400 });

  const [{ data: contato }, { data: envios }] = await Promise.all([
    supabase.from("max_contacts").select("phone").eq("id", contact).maybeSingle(),
    supabase.from("painel_envios").select(CAMPOS_ENVIO).eq("agente", "max").eq("contact_id", contact).order("created_at").limit(500),
  ]);
  const telefone = String(contato?.phone ?? "").replace(/\D/g, "");
  let janela: { aberta: boolean; ultima: string | null; erro?: string } = { aberta: false, ultima: null };
  // Só pergunta a janela quando pedem (a tela pergunta a cada 30 s, não a cada 8 s).
  if (telefone && req.nextUrl.searchParams.get("janela") === "1") {
    try {
      const r = await chamarPonteMax(supabase, "/painel/janela", { telefone });
      if (r.status === 200) janela = { aberta: !!r.body.aberta, ultima: (r.body.ultima_txt as string) ?? null };
      else janela = { aberta: false, ultima: null, erro: `ponte respondeu ${r.status}` };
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

  const { data: contato } = await supabase.from("max_contacts").select("id, phone, name").eq("id", contact).maybeSingle();
  const telefone = String(contato?.phone ?? "").replace(/\D/g, "");
  if (!telefone) return NextResponse.json({ error: "Conversa sem telefone." }, { status: 404 });

  const autor_nome = nomeDoAutor(access.email!);
  const { data: envio, error } = await supabase
    .from("painel_envios")
    .insert({ agente: "max", contact_id: contact, telefone, texto, autor_email: access.email, autor_nome })
    .select("id")
    .single();
  if (error || !envio) return NextResponse.json({ error: error?.message ?? "não gravou" }, { status: 500 });

  let status: "enviado" | "fora_janela" | "erro" = "erro";
  let detalhe: string | null = null;
  let wamid: string | null = null;
  try {
    const r = await chamarPonteMax(supabase, "/painel/enviar", {
      id: envio.id,
      telefone,
      texto,
      autor_nome,
      autor_email: access.email,
      nome: contato?.name ?? null,
    });
    if (r.status === 200 && r.body.ok) {
      status = "enviado";
      wamid = (r.body.wamid as string) ?? null;
    } else if (r.status === 409) {
      status = "fora_janela";
      detalhe = `a última mensagem do cliente foi em ${r.body.ultima_txt ?? "?"}; fora das 24 h o WhatsApp não deixa mandar texto livre`;
    } else {
      detalhe = `não saiu (${r.status}${r.body.detalhe ? `: ${String(r.body.detalhe)}` : r.body.erro ? `: ${String(r.body.erro)}` : ""})`;
    }
  } catch (e) {
    detalhe = `ponte do Max fora do ar: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
  }
  const { data: final } = await supabase
    .from("painel_envios")
    .update({ status, detalhe, wamid, enviado_em: status === "enviado" ? new Date().toISOString() : null })
    .eq("id", envio.id)
    .select(CAMPOS_ENVIO)
    .single();
  return NextResponse.json({ envio: final }, { status: status === "enviado" ? 200 : 422 });
}
