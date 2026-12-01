import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { canAccess } from "@/lib/access";
import { limparTexto, msgInterna, previa } from "@/lib/max-whatsapp";

// WhatsApp do Max (aba /whatsapp-max): só leitura. Lê o espelho das conversas
// do Max (max_messages/max_contacts, o mesmo do app do Max). Não manda nada.
//
// GET              → lista das conversas (RPC max_whatsapp_lista) + hora da
//                    última mensagem gravada no espelho
// GET ?contact=ID  → a conversa inteira (até as últimas 3.000 mensagens), sem
//                    os registros internos do agente, com link assinado das
//                    mídias (bucket privado max-media, 1 h)

export const dynamic = "force-dynamic";

const LIMITE_MSGS = 3000;
const PAGINA = 1000; // max_rows do PostgREST

interface LinhaLista {
  contact_id: string;
  nome: string | null;
  telefone: string | null;
  perfil: string;
  produtos: string | null;
  ultima_em: string | null;
  ultimo_texto: string | null;
  ultimo_tipo: string | null;
  ultimo_de: "cliente" | "max";
  ultimo_canal: string | null;
  total: number;
  usa_app: boolean | null;
}

interface LinhaMsg {
  id: string;
  created_at: string;
  direction: "in" | "out";
  channel: string | null;
  kind: string | null;
  body: string | null;
  media: { path?: string; mime?: string; name?: string; play_path?: string } | null;
}

export async function GET(req: NextRequest) {
  const access = await getAccess();
  if (!access.authed || !canAccess("/whatsapp-max", access)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });

  const contact = req.nextUrl.searchParams.get("contact");
  if (!contact) {
    const lista = await supabase.rpc("max_whatsapp_lista", { p_limite: 2000 });
    if (lista.error) return NextResponse.json({ error: lista.error.message }, { status: 500 });
    const conversas = ((lista.data ?? []) as LinhaLista[]).map((c) => ({
      ...c,
      ultimo_texto: previa(c.ultimo_texto, c.ultimo_tipo),
    }));
    // Última mensagem gravada no espelho (geral e por canal): a tela usa pra
    // avisar quando a sincronização do Max está atrasada.
    const ultima = (canal?: string) =>
      conversas
        .filter((c) => !canal || c.ultimo_canal === canal)
        .reduce<string | null>((m, c) => (c.ultima_em && (!m || c.ultima_em > m) ? c.ultima_em : m), null);
    const sync = { ultima_msg: ultima(), ultima_whatsapp: ultima("whatsapp"), ultima_app: ultima("app") };
    return NextResponse.json({ conversas, sync, agora: new Date().toISOString() });
  }

  if (!/^[0-9a-f-]{36}$/i.test(contact)) {
    return NextResponse.json({ error: "Contato inválido." }, { status: 400 });
  }

  const { data: contato } = await supabase
    .from("max_contacts")
    .select("id, name, phone, created_at, last_seen_at")
    .eq("id", contact)
    .maybeSingle();
  if (!contato) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });

  // Mais novas primeiro, em páginas, até o limite; depois põe em ordem.
  const linhas: LinhaMsg[] = [];
  for (let de = 0; de < LIMITE_MSGS; de += PAGINA) {
    const { data, error } = await supabase
      .from("max_messages")
      .select("id, created_at, direction, channel, kind, body, media")
      .eq("contact_id", contact)
      .order("created_at", { ascending: false })
      .order("seq", { ascending: false })
      .range(de, de + PAGINA - 1);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    linhas.push(...((data ?? []) as LinhaMsg[]));
    if (!data || data.length < PAGINA) break;
  }
  const cortada = linhas.length >= LIMITE_MSGS;
  linhas.reverse();

  const visiveis = linhas.filter((m) => !msgInterna(m.body));

  // Links das mídias (bucket privado). Áudio do WhatsApp vem em Ogg/Opus, que o
  // Safari/iPhone não toca (0:00/0:00): quando já tem a cópia M4A (play_path,
  // gerada pelo conversor do Foley), assina ela.
  const tocavel = (m: LinhaMsg) => m.media?.play_path || m.media?.path;
  const caminhos = visiveis.map(tocavel).filter((p): p is string => !!p);
  const links = new Map<string, string>();
  for (let i = 0; i < caminhos.length; i += 200) {
    const { data } = await supabase.storage.from("max-media").createSignedUrls(caminhos.slice(i, i + 200), 3600);
    for (const d of data ?? []) if (d.path && d.signedUrl) links.set(d.path, d.signedUrl);
  }

  const msgs = visiveis.map((m) => {
    const l = limparTexto(m.body);
    const ty = l.video && (!m.kind || m.kind === "text") ? "video" : m.kind || "text";
    return {
      id: m.id,
      d: m.created_at,
      s: m.direction === "in" ? "c" : "m",
      ch: m.channel,
      ty,
      tx: l.tx,
      arq: l.arquivos,
      u: tocavel(m) ? links.get(tocavel(m) as string) ?? null : null,
      nm: m.media?.name ?? null,
    };
  });

  return NextResponse.json({
    contato,
    msgs,
    escondidas: linhas.length - visiveis.length,
    cortada,
    agora: new Date().toISOString(),
  });
}
