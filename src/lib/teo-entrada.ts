import type { SupabaseClient } from "@supabase/supabase-js";
import { historico, imersaoPendente, unnichat } from "@/lib/teo";
import { chaveFone } from "@/lib/diagnostico";

// Quem escreve pro WhatsApp do Canal entra no Téo. A automação "Téo: entrada"
// do Unnichat chama o webhook com ?etapa=teo-entrada a cada mensagem recebida;
// a fila chama esta função (e não o processamento normal do lead, pra não
// mexer na etapa do funil).
//
// - Vale sempre, com o Téo ligado (teo_config.ligado). Começou na Black e
//   ficou amarrada ao black_ate; Fernando, 03/12: "religa a entrada, sem prazo
//   pra encerrar" (sem ela, as calls caíram de ~18 pra ~4 por dia).
// - Contato novo no Téo: entra como "novo" (a janela está aberta, então o
//   Téo responde a mensagem dele).
// - Conversa encerrada (sem resposta) ou parada no limite: volta pro Téo.
// - Conversa com vendedor (humano por call, vendedor, suporte…): fica onde está,
//   a não ser que esse contato seja antigo (DONO_RECENTE_DIAS): a venda é de
//   quem está vendendo agora (Fernando, 14/11: "o Breno conversou com ele 2
//   meses atrás, dane-se, agora a venda é do Téo").
// - Conversa atribuída ao Diego: o Téo não entra.
// - Comprador da Imersão, até o domingo da turma: o Téo não entra (Fernando,
//   25/11: "Quem compra imersão tem que só fazer a imersão, não tem que fazer
//   call"); se estava com o Téo, sai.
const DONO_RECENTE_DIAS = 15;

// O vendedor ainda está com o lead? Só se a passagem pro time é recente, ou se
// alguém do time escreveu (mensagem digitada) ou tem call com ele nos últimos
// DONO_RECENTE_DIAS. Conversa com o Diego nunca volta.
async function vendedorRecente(supabase: SupabaseClient, id: string, desdeHumano: string | null): Promise<boolean> {
  const limite = Date.now() - DONO_RECENTE_DIAS * 86400_000;
  if (!desdeHumano || new Date(desdeHumano).getTime() >= limite) return true;
  return vendedorFalouRecente(supabase, id);
}

// Alguém do time escreveu (mensagem digitada) ou tem call com o lead nos
// últimos DONO_RECENTE_DIAS? Conversa com o Diego conta como sim.
async function vendedorFalouRecente(supabase: SupabaseClient, id: string): Promise<boolean> {
  const limite = Date.now() - DONO_RECENTE_DIAS * 86400_000;
  const { data: calls } = await supabase
    .from("teo_calls")
    .select("id")
    .eq("contact_id", id)
    .neq("status", "cancelada")
    .gte("inicio", new Date(limite).toISOString())
    .limit(1);
  if (calls?.length) return true;
  const dono = await supabase.rpc("teo_unnichat", { p_method: "GET", p_path: `/contact/${id}/assign`, p_body: null });
  const atual = ((dono.data as { body?: { data?: { name?: string } | null } } | null)?.body?.data?.name ?? "") as string;
  if (/diego/i.test(atual)) return true;
  const msgs = await historico(supabase, id).catch(() => null);
  if (!msgs) return true; // na dúvida, fica com o vendedor
  return msgs.some(
    (m) =>
      m.senderBy === "user" &&
      !m.origin &&
      ["message", "audio", "image", "document", "video"].includes(m.type) &&
      new Date(m.date).getTime() >= limite
  );
}

// Resposta aos avisos de atraso dos grupos (migração 0139): quem recebeu
// atraso_1/3/6 nos últimos 10 dias e tocou em "Quero regularizar" ganha a 2ª
// via; em "Não quero renovar", para de receber aviso e sai do grupo na próxima
// consulta do Foley. O painel trata e o Téo não entra. Qualquer outra mensagem
// segue o caminho de sempre.
async function respostaAvisoAtraso(
  supabase: SupabaseClient,
  contato: { id?: string; phoneNumber?: string; lastMessage?: string } | undefined
): Promise<boolean> {
  const texto = contato?.lastMessage?.trim();
  if (!contato?.id || !contato.phoneNumber || !texto || texto.length > 60) return false;
  const { data, error } = await supabase.rpc("foley_botao", {
    p_contact_id: contato.id,
    p_phone: contato.phoneNumber,
    p_texto: texto,
  });
  if (error) throw new Error(`foley_botao: ${error.message}`);
  return ((data as { acao?: string } | null)?.acao ?? "nada") !== "nada";
}

// Comprador do Airbnb do Zero (Fernando, 05/12): do Téo até a call marcada.
// Ver lib/teo-adz (varredura) pro histórico do caso.
const TAG_ADZ = /comprou-airbnb-do-zero/i;
export async function ehCompradorAdz(
  supabase: SupabaseClient,
  contato: { id?: string; tags?: unknown } | undefined
): Promise<boolean> {
  if (!contato?.id) return false;
  // O webhook manda as tags como texto ("a, b"); a API, como lista.
  const tags = Array.isArray(contato.tags)
    ? contato.tags.map((t) => (typeof t === "string" ? t : (t as { name?: string })?.name ?? "")).join(",")
    : typeof contato.tags === "string"
      ? contato.tags
      : "";
  if (TAG_ADZ.test(tags)) return true;
  const { data } = await supabase
    .from("campanha_alunos")
    .select("id")
    .eq("contact_id", contato.id)
    .ilike("produto", "airbnb do zero")
    .limit(1);
  return Boolean(data?.length);
}

// Call marcada (não cancelada) que ainda não passou: aí o vendedor já entrou
// do jeito certo e a conversa fica com ele.
export async function temCallAtiva(supabase: SupabaseClient, contactId: string): Promise<boolean> {
  const { data } = await supabase
    .from("teo_calls")
    .select("id")
    .eq("contact_id", contactId)
    .neq("status", "cancelada")
    .gte("inicio", new Date(Date.now() - 2 * 3600_000).toISOString())
    .limit(1);
  return Boolean(data?.length);
}

async function ehDiagnostico(supabase: SupabaseClient, telefone: string | null): Promise<boolean> {
  const chave = chaveFone(telefone);
  if (!chave) return false;
  const { data: cfg } = await supabase.from("teo_config").select("diagnostico").eq("id", 1).maybeSingle();
  const d = (cfg as { diagnostico?: { ate?: string } | null } | null)?.diagnostico;
  if (!d?.ate || new Date(d.ate).getTime() < Date.now()) return false;
  const [{ data: cv }, { data: fi }] = await Promise.all([
    supabase.from("diagnostico_convites").select("chave").eq("chave", chave).limit(1),
    supabase.from("diagnostico_fichas").select("id").eq("whatsapp_chave", chave).eq("teste", false).limit(1),
  ]);
  return Boolean(cv?.length || fi?.length);
}

// Leads do Instagram (Gusta 07/12 LISTA; Fernando 08/12 VIDIGAL/FLORIPA/BLACK):
// o botão "Chamar no WhatsApp" das automações "DIGITE > ..." do @romulovillela
// abre este WhatsApp com a frase "Comentei <PALAVRA> no Instagram do Rômulo...".
// Quem chega com ela ganha a tag ig-<palavra> no Unnichat (origem, pra medir) e
// uma linha no webhook_log. O roteiro da conversa está em
// teo_config.instrucoes_extras (blocos [[IG-...]]).
const ORIGENS_IG: { origem: string; frase: RegExp; tagId: string; nome: string }[] = [
  { origem: "ig-lista", frase: /comentei\s+lista/i, tagId: "01a25181-c71d-7778-8d03-dfa10e212f07", nome: "Instagram LISTA" },
  { origem: "ig-vidigal", frase: /comentei\s+vidigal/i, tagId: "01a25849-bde1-737d-9a5f-be7ce593c853", nome: "Instagram VIDIGAL" },
  { origem: "ig-floripa", frase: /comentei\s+floripa/i, tagId: "01a25849-c7b1-714c-9000-b5ed097089a2", nome: "Instagram FLORIPA" },
  { origem: "ig-black", frase: /comentei\s+black/i, tagId: "01a25849-ca1b-738c-a2ca-3201846a40bc", nome: "Instagram BLACK" },
];
async function marcarOrigemIg(
  supabase: SupabaseClient,
  contato: { id?: string; name?: string; lastMessage?: string } | undefined
): Promise<void> {
  if (!contato?.id) return;
  const o = ORIGENS_IG.find((x) => x.frase.test(contato.lastMessage ?? ""));
  if (!o) return;
  try {
    const r = await unnichat(supabase, "POST", `/contact/${contato.id}/tags`, { tag_id: o.tagId });
    const ok = r.status >= 200 && r.status < 300 && (r.body as { success?: boolean } | null)?.success !== false;
    await supabase.from("webhook_log").insert({
      source: "teo",
      note: ok ? `origem ${o.origem} (${o.nome})` : `origem ${o.origem}: tag falhou`,
      body: { contact_id: contato.id, nome: contato.name ?? null, origem: o.origem, status: r.status },
    });
  } catch {
    // a marcação de origem nunca segura a entrada no Téo
  }
}

export async function inscreverEntrada(
  supabase: SupabaseClient,
  body: unknown
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const contato = (
    body as { contact?: { id?: string; name?: string; phoneNumber?: string; lastMessage?: string; tags?: unknown } } | null
  )?.contact;
  const id = contato?.id;
  if (!id) return { ok: true };
  if (await respostaAvisoAtraso(supabase, contato)) return { ok: true };
  await marcarOrigemIg(supabase, contato);
  const { data: cfg } = await supabase.from("teo_config").select("ligado, vendedores").eq("id", 1).maybeSingle();
  if (!cfg?.ligado) return { ok: true };

  const turmaImersao = await imersaoPendente(supabase, contato?.phoneNumber ?? null);
  if (turmaImersao) {
    const { data: saiu } = await supabase
      .from("teo_conversas")
      .update({ estado: "encerrado", motivo_humano: "imersao", proxima_checagem: null, atualizado_em: new Date().toISOString() })
      .eq("contact_id", id)
      .in("estado", ["novo", "em_conversa"])
      .select("contact_id");
    if (saiu?.length) {
      await supabase.from("webhook_log").insert({
        source: "teo",
        note: "comprador da Imersão: o Téo sai",
        body: { contact_id: id, nome: contato?.name ?? null, turma: turmaImersao },
      });
    }
    return { ok: true };
  }

  const { data: ja } = await supabase
    .from("teo_conversas")
    .select("estado, motivo_humano, atualizado_em")
    .eq("contact_id", id)
    .maybeSingle();
  // Diagnóstico com o Fernando (migração 0176): quem recebeu o convite ou
  // preencheu a ficha é do Téo enquanto o modo estiver ligado, mesmo que um
  // vendedor tenha falado com ele (Gusta, 04/12: Flávio e Breno fora).
  const diag = await ehDiagnostico(supabase, contato?.phoneNumber ?? null);
  // Comprador do Airbnb do Zero: do Téo até a call marcada, mesmo que o
  // Unnichat tenha distribuído a conversa pra um vendedor (Fernando, 05/12).
  // Com call marcada, fica com o vendedor.
  const adz = !diag && (await ehCompradorAdz(supabase, contato));
  if (ja) {
    if (
      ja.estado === "encerrado" ||
      (ja.estado === "humano" && ja.motivo_humano === "limite") ||
      (diag && ja.estado === "humano") ||
      (adz && ja.estado === "humano" && ja.motivo_humano === "vendedor" && !(await temCallAtiva(supabase, id)))
    ) {
      await supabase
        .from("teo_conversas")
        .update({ estado: "em_conversa", motivo_humano: null, proxima_checagem: null, ativo: true, atualizado_em: new Date().toISOString() })
        .eq("contact_id", id);
      await supabase.from("webhook_log").insert({
        source: "teo",
        note: adz && ja.estado === "humano" ? "entrada: comprador ADZ voltou pro Téo" : "entrada: voltou pro Téo",
        body: { contact_id: id, nome: contato?.name ?? null },
      });
    } else if (ja.estado === "humano" && !(await vendedorRecente(supabase, id, ja.atualizado_em as string | null))) {
      await supabase
        .from("teo_conversas")
        .update({
          estado: "em_conversa",
          motivo_humano: null,
          black_passou_em: null,
          black_vendedor: null,
          black_retomou_em: null,
          followup_etapa: 0,
          silencio_desde: null,
          followup_em: null,
          proxima_checagem: null,
          ativo: true,
          atualizado_em: new Date().toISOString(),
        })
        .eq("contact_id", id);
      await supabase.from("webhook_log").insert({
        source: "teo",
        note: `entrada: voltou pro Téo (vendedor sem contato há ${DONO_RECENTE_DIAS}+ dias)`,
        body: { contact_id: id, nome: contato?.name ?? null, motivo_antes: ja.motivo_humano ?? null },
      });
    } else if (ja.estado !== "humano") {
      // Já está com o Téo: só garante que a mensagem nova seja lida agora.
      await supabase.from("teo_conversas").update({ proxima_checagem: null }).eq("contact_id", id);
    }
    return { ok: true };
  }

  const dono = await supabase.rpc("teo_unnichat", { p_method: "GET", p_path: `/contact/${id}/assign`, p_body: null });
  const donoData = (dono.data as { body?: { data?: { id?: string; name?: string } | null } } | null)?.body?.data ?? null;
  const atual = (donoData?.name ?? "") as string;
  if (/diego/i.test(atual)) return { ok: true };
  // Primeira vez no Téo, mas o vendedor a quem o contato está atribuído falou
  // com ele (ou tem call) nos últimos DONO_RECENTE_DIAS: fica com o vendedor,
  // como na conversa que já existia (a regra valia só pra quem já estava no Téo).
  // Só vendedor ativo (teo_config.vendedores): quem saiu do time não segura o lead.
  const vendedores = ((cfg as { vendedores?: { atendente_id?: string }[] | null }).vendedores ?? []) as { atendente_id?: string }[];
  const comVendedor =
    !diag &&
    !adz &&
    Boolean(donoData?.id) &&
    vendedores.some((v) => v.atendente_id === donoData?.id) &&
    (await vendedorFalouRecente(supabase, id));

  const { error } = await supabase.from("teo_conversas").insert({
    contact_id: id,
    nome: contato?.name ?? null,
    telefone: contato?.phoneNumber ?? null,
    estado: comVendedor ? "humano" : "novo",
    ...(comVendedor ? { motivo_humano: "vendedor" } : {}),
  });
  if (error && !/duplicate|unique/i.test(error.message)) return { ok: false, erro: error.message };
  if (!error) {
    await supabase.from("webhook_log").insert({
      source: "teo",
      note: comVendedor ? "entrada: fica com o vendedor (falou nos últimos 15 dias)" : adz ? "inscrito (entrada, comprador ADZ)" : "inscrito (entrada)",
      body: { contact_id: id, nome: contato?.name ?? null, estava_com: atual || null },
    });
  }
  return { ok: true };
}
