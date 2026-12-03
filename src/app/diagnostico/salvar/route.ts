import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { CAMPOS, PERGUNTAS, chaveFone, classifica, limpaResposta, mailchimpDiagnostico } from "@/lib/diagnostico";

// Salva a ficha do /diagnostico a cada passo (público, sem login; escreve com a
// service role em alfaiate.diagnostico_fichas, que ninguém de fora lê).
// 1º passo com nome+WhatsApp cria a linha e devolve o token; os seguintes
// atualizam a mesma linha pelo token. final=true classifica (perfil/sem_perfil)
// e manda pro Mailchimp. Sem token válido não altera nada de ninguém.

export const dynamic = "force-dynamic";

const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "fbp", "fbc"] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function curto(v: unknown, n = 300): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null;
}

export async function POST(req: NextRequest) {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ ok: false, erro: "indisponivel" }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, erro: "json" }, { status: 400 });
  }
  const bruto = (body.respostas ?? {}) as Record<string, unknown>;
  const respostas: Record<string, string> = {};
  for (const id of CAMPOS) {
    const v = limpaResposta(id, bruto[id]);
    if (v !== null) respostas[id] = v;
  }
  const passo = Number.isInteger(body.passo) ? Math.max(0, Math.min(PERGUNTAS.length, body.passo as number)) : null;
  const final = body.final === true;
  const token = typeof body.token === "string" && UUID_RE.test(body.token) ? body.token : null;
  const t = db.schema("alfaiate").from("diagnostico_fichas");

  const linha: Record<string, unknown> = { ...respostas, respostas, ultima_pergunta: passo };
  if (respostas.whatsapp) linha.whatsapp_chave = chaveFone(respostas.whatsapp);

  let id: string;
  let tok: string;
  let atual: Record<string, string | null> = {};
  if (token) {
    const { data, error } = await t.select("id, token, respostas, status, enviado_em").eq("token", token).maybeSingle();
    if (error) return NextResponse.json({ ok: false, erro: "db" }, { status: 500 });
    if (!data) return NextResponse.json({ ok: false, erro: "token" }, { status: 404 });
    // Ficha já enviada não é reescrita.
    if (data.enviado_em) return NextResponse.json({ ok: true, token, status: data.status });
    atual = (data.respostas ?? {}) as Record<string, string | null>;
    linha.respostas = { ...atual, ...respostas };
    id = data.id;
    tok = data.token;
    const { error: e2 } = await t.update(linha).eq("id", id);
    if (e2) return NextResponse.json({ ok: false, erro: "db" }, { status: 500 });
  } else {
    if (!respostas.nome || !respostas.whatsapp) return NextResponse.json({ ok: false, erro: "nome_whatsapp" }, { status: 400 });
    const meta = (body.meta ?? {}) as Record<string, unknown>;
    for (const k of UTM) linha[k] = curto(meta[k]);
    linha.origem = curto(meta.referrer, 500);
    linha.landing_url = curto(meta.url, 1000);
    linha.user_agent = curto(req.headers.get("user-agent"), 400);
    linha.teste = meta.teste === true || /\bteste\b/i.test(respostas.nome);
    const { data, error } = await t.insert(linha).select("id, token").single();
    if (error || !data) return NextResponse.json({ ok: false, erro: "db" }, { status: 500 });
    id = data.id;
    tok = data.token;
  }

  if (!final) return NextResponse.json({ ok: true, token: tok });

  const tudo = { ...atual, ...respostas } as Record<string, string | undefined>;
  const faltando = PERGUNTAS.filter((p) => !tudo[p.id]).map((p) => p.id);
  if (faltando.length) return NextResponse.json({ ok: false, erro: "faltando", faltando, token: tok }, { status: 400 });

  const status = classifica(tudo);
  await t.update({ status, enviado_em: new Date().toISOString() }).eq("id", id);

  // Mailchimp: falha não derruba o envio (fica registrada na ficha).
  let mc: { ok: boolean; erro?: string };
  try {
    mc = await mailchimpDiagnostico({
      email: tudo.email!,
      nome: tudo.nome,
      whatsapp: tudo.whatsapp,
      imoveis_faixa: tudo.imoveis_faixa,
      faturamento_faixa: tudo.faturamento_faixa,
      status,
    });
  } catch (e) {
    mc = { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
  await t.update({ mailchimp_ok: mc.ok, mailchimp_erro: mc.erro ?? null, mailchimp_em: new Date().toISOString() }).eq("id", id);
  if (!mc.ok) console.error("diagnostico mailchimp", id, mc.erro);

  // Agendamento automático: DESLIGADO até os sócios decidirem quem faz as
  // calls. Pra ligar, definir DIAGNOSTICO_AGENDA_URL na Vercel (link da agenda)
  // e a tela final de quem tem perfil mostra o botão de marcar.
  const agenda = status === "perfil" ? process.env.DIAGNOSTICO_AGENDA_URL?.trim() || null : null;
  return NextResponse.json({ ok: true, token: tok, status, agenda });
}
