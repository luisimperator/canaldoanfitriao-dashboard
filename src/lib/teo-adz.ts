import type { SupabaseClient } from "@supabase/supabase-js";
import { historico, imersaoPendente } from "@/lib/teo";
import { inscreverEntrada, temCallAtiva } from "@/lib/teo-entrada";

// Comprador do Airbnb do Zero é do Téo até a call marcada (Fernando, 05/12
// 00h18: "não era pra colocar os vendedores na jogada. Quem tem que marcar a
// call é o Téo").
//
// O que aconteceu: o convite adz_convite saiu em 01/12 18h48 e os compradores
// responderam na mesma noite. A entrada do Téo (lib/teo-entrada) ainda estava
// amarrada ao fim da Black (black_ate 30/11 23h59) e ignorou as respostas; o
// Unnichat distribuiu as conversas pro Flávio/Breno e ninguém respondeu. A
// entrada voltou a valer sempre em 03/12 (#536), mas quem já tinha respondido
// não mandou mensagem nova e ficou sem resposta.
//
// Duas peças:
// 1. ehCompradorAdz: a entrada trata o comprador como o convite do Diagnóstico
//    (vai pro Téo mesmo com vendedor atribuído), a não ser que já tenha call.
// 2. varrerAdz: rede de segurança, a cada 5 minutos. Comprador do ADZ
//    (campanha_alunos produto Airbnb do Zero, ondas 15/16, que já trazem o
//    contact_id) que escreveu nas últimas 24h (janela aberta) e não teve
//    resposta nossa depois (template não conta) e não está com o Téo: faz a
//    mesma entrada que o webhook faria. Mensagem de fora da janela não entra
//    sozinha (retomada só com ok dos sócios).

const JANELA_MS = 24 * 3600_000;
// O que ficou pra trás antes do conserto (Angela, Marília, Rafael…) não entra
// sozinho: a retomada sai com ok dos sócios (Fernando/Gusta).
const DESDE = Date.parse("2026-12-05T03:30:00Z");
const MAX_POR_RODADA = 30;
const TIPOS_RESPOSTA = ["message", "audio", "image", "document", "video"];

interface Comprador {
  contact_id: string;
  nome: string | null;
  telefone: string | null;
}

export async function varrerAdz(supabase: SupabaseClient, agora = new Date()): Promise<string[]> {
  if (agora.getMinutes() % 5 !== 1) return [];
  const { data, error } = await supabase
    .from("campanha_alunos")
    .select("contact_id, nome, telefone")
    .ilike("produto", "airbnb do zero")
    .not("contact_id", "is", null)
    .limit(500);
  if (error) throw new Error(`campanha_alunos: ${error.message}`);
  const vistos = new Set<string>();
  const compradores = ((data ?? []) as Comprador[]).filter((c) => {
    if (vistos.has(c.contact_id)) return false;
    vistos.add(c.contact_id);
    return true;
  });
  if (!compradores.length) return [];

  const { data: conv } = await supabase
    .from("teo_conversas")
    .select("contact_id, estado, motivo_humano")
    .in(
      "contact_id",
      compradores.map((c) => c.contact_id)
    );
  // Com o Téo, ou com gente do time por outro motivo (call, suporte, preço…):
  // não mexe. Só quem não está no Téo, encerrado ou parado com vendedor/limite.
  const fora = new Set(
    ((conv ?? []) as { contact_id: string; estado: string; motivo_humano: string | null }[])
      .filter(
        (x) =>
          x.estado === "novo" ||
          x.estado === "em_conversa" ||
          (x.estado === "humano" && !["vendedor", "limite"].includes(x.motivo_humano ?? ""))
      )
      .map((x) => x.contact_id)
  );

  const feitos: string[] = [];
  for (const c of compradores.filter((x) => !fora.has(x.contact_id)).slice(0, MAX_POR_RODADA)) {
    const msgs = await historico(supabase, c.contact_id).catch(() => null);
    if (!msgs?.length) continue;
    const iCli = msgs.findLastIndex((m) => m.senderBy === "contact" && m.type !== "note" && m.type !== "info");
    if (iCli < 0) continue;
    const ultima = msgs[iCli];
    const quando = new Date(ultima.date).getTime();
    if (agora.getTime() - quando > JANELA_MS || quando < DESDE) continue;
    // Já respondemos (Téo ou alguém do time, por texto/áudio/mídia) depois dele.
    if (msgs.slice(iCli + 1).some((m) => m.senderBy === "user" && TIPOS_RESPOSTA.includes(m.type))) continue;
    if (await temCallAtiva(supabase, c.contact_id)) continue;
    // Comprador da Imersão até a turma: o Téo não entra (Fernando, 25/11).
    if (await imersaoPendente(supabase, c.telefone)) continue;
    // Uma vez por mensagem: se a entrada não levou pro Téo (ex.: Diego), não insiste.
    const { data: ja } = await supabase
      .from("webhook_log")
      .select("id")
      .eq("source", "teo")
      .like("note", "varredura adz%")
      .eq("body->>contact_id", c.contact_id)
      .eq("body->>respondeu_em", ultima.date)
      .limit(1);
    if (ja?.length) continue;
    const r = await inscreverEntrada(supabase, {
      contact: {
        id: c.contact_id,
        name: c.nome,
        phoneNumber: c.telefone,
        lastMessage: ultima.message ?? "",
        tags: "comprou-airbnb-do-zero",
      },
    });
    await supabase.from("webhook_log").insert({
      source: "teo",
      note: "varredura adz: comprador respondeu e ficou sem resposta",
      body: {
        contact_id: c.contact_id,
        nome: c.nome,
        respondeu_em: ultima.date,
        texto: (ultima.message ?? "").slice(0, 120),
        ok: r.ok,
        erro: r.ok ? null : r.erro,
      },
    });
    feitos.push(`varredura adz: ${c.nome ?? c.contact_id}`);
  }
  return feitos;
}
