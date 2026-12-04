import type { SupabaseClient } from "@supabase/supabase-js";
import { historico, unnichat } from "@/lib/teo";
import { inscreverEntrada } from "@/lib/teo-entrada";
import { diagAtivo, type DiagConfig } from "@/lib/teo-diagnostico";

// Rede de segurança do convite do Diagnóstico (Foley, 04/12 11h47). A resposta
// ao convite só chega ao Téo pela automação "Téo: entrada" do Unnichat
// (gatilho "interage com o cliente" -> webhook). Em 04/12 a Liziane tocou em
// "Quero uma vaga" às 11h28 e o Unnichat não chamou o webhook (nenhuma linha
// em webhook_log, nenhum erro na automação): a conversa ficou com o Flávio
// por distribuição automática e ninguém respondeu. Os outros cliques do mesmo
// lote chegaram, então é falha avulsa do gatilho, que não dá pra consertar do
// nosso lado. Aqui o painel não depende dele: a cada 2 minutos, com o modo
// diagnóstico ligado, olha a conversa de quem recebeu o convite do Téo nas
// últimas 36h e ainda não está com o Téo; se o aluno respondeu depois do
// template e ninguém respondeu depois dele, faz a mesma entrada que o webhook
// faria (inscreverEntrada) e o Téo responde na rodada seguinte.

const JANELA_H = 36;
const MAX_POR_RODADA = 40;

interface Convite {
  chave: string;
  telefone: string;
  contact_id: string | null;
  nome: string | null;
  template: string | null;
  enviado_em: string | null;
}

function variantes(tel: string): string[] {
  const d = tel.replace(/\D/g, "");
  if (d.length === 13) return [d, d.slice(0, 4) + d.slice(5)];
  if (d.length === 12) return [d, d.slice(0, 4) + "9" + d.slice(4)];
  return [d];
}

async function achaContato(supabase: SupabaseClient, tel: string): Promise<{ id: string; name: string | null } | null> {
  for (const p of variantes(tel)) {
    const r = await unnichat(supabase, "POST", "/contact/search", { phone: p }).catch(() => null);
    const data = (r?.body as { data?: unknown } | null)?.data;
    const lista = (Array.isArray(data) ? data : data ? [data] : []) as { id?: string; name?: string }[];
    const c = lista.find((x) => x && typeof x.id === "string");
    if (c?.id) return { id: c.id, name: c.name ?? null };
  }
  return null;
}

export async function varrerConvitesDiag(
  supabase: SupabaseClient,
  cfg: { diagnostico?: DiagConfig | null }
): Promise<string[]> {
  if (!diagAtivo(cfg)) return [];
  if (new Date().getMinutes() % 2 !== 0) return [];
  const desde = new Date(Date.now() - JANELA_H * 3600_000).toISOString();
  const { data, error } = await supabase
    .from("diagnostico_convites")
    .select("chave, telefone, contact_id, nome, template, enviado_em")
    .gte("enviado_em", desde)
    .limit(200);
  if (error) throw new Error(`convites: ${error.message}`);
  // Só o canal do Téo: os convites do Max saem pelo WhatsApp dele, não pelo Unnichat.
  const convites = ((data ?? []) as Convite[]).filter((c) => !/^max/i.test(c.template ?? ""));
  if (!convites.length) return [];

  for (const c of convites) {
    if (c.contact_id) continue;
    const achado = await achaContato(supabase, c.telefone);
    if (!achado) continue;
    c.contact_id = achado.id;
    await supabase.from("diagnostico_convites").update({ contact_id: achado.id }).eq("chave", c.chave);
  }

  const ids = convites.map((c) => c.contact_id).filter((x): x is string => Boolean(x));
  const { data: conv } = await supabase.from("teo_conversas").select("contact_id, estado").in("contact_id", ids);
  const comTeo = new Set(
    ((conv ?? []) as { contact_id: string; estado: string }[])
      .filter((x) => x.estado === "novo" || x.estado === "em_conversa")
      .map((x) => x.contact_id)
  );

  const feitos: string[] = [];
  for (const c of convites.filter((x) => x.contact_id && !comTeo.has(x.contact_id)).slice(0, MAX_POR_RODADA)) {
    const msgs = await historico(supabase, c.contact_id!).catch(() => null);
    if (!msgs?.length) continue;
    const envio = c.enviado_em ? new Date(c.enviado_em).getTime() - 120_000 : 0;
    const iTpl = msgs.findLastIndex((m) => m.type === "template" && new Date(m.date).getTime() >= envio);
    if (iTpl < 0) continue;
    const depois = msgs.slice(iTpl + 1);
    const iCli = depois.findLastIndex((m) => m.senderBy === "contact");
    if (iCli < 0) continue;
    // Alguém (time ou Téo) já respondeu depois da última mensagem do aluno: não é vácuo.
    if (depois.slice(iCli + 1).some((m) => m.senderBy === "user" && m.type !== "note")) continue;
    const ultima = depois[iCli];
    const r = await inscreverEntrada(supabase, {
      contact: { id: c.contact_id, name: c.nome, phoneNumber: c.telefone, lastMessage: ultima.message ?? "" },
    });
    await supabase.from("webhook_log").insert({
      source: "teo",
      note: "varredura diag: resposta ao convite sem aviso do Unnichat",
      body: {
        contact_id: c.contact_id,
        nome: c.nome,
        respondeu_em: ultima.date,
        texto: (ultima.message ?? "").slice(0, 120),
        ok: r.ok,
        erro: r.ok ? null : r.erro,
      },
    });
    feitos.push(`varredura diag: ${c.nome ?? c.contact_id}`);
  }
  return feitos;
}
