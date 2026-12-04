import type { SupabaseClient } from "@supabase/supabase-js";
import { chaveFone } from "@/lib/diagnostico";

// Diagnóstico da operação com o Fernando (Gusta, 04/12 10h13): o convite sai
// pelo Unnichat (templates diag_convite / diag_convite_max / diag_horarios) e o
// Téo marca o horário. Tudo aqui vale só pra quem recebeu o convite
// (diagnostico_convites) ou preencheu a ficha (diagnostico_fichas); as outras
// conversas do Téo não mudam. Liga e desliga por teo_config.diagnostico
// (horários, até quando), sem deploy. A agenda (Teams do anfitriao@ + Google Calendar, Foley 04/12;
// Fernando 04/12 15h50: fica no Teams, com a política da Pitacus deixando anônimo iniciar a reunião), o
// link e o lembrete de 1h antes ficam com o robô do Foley, que lê
// diagnostico_agenda.

export interface DiagConfig {
  /** até quando o modo vale (ISO); depois disso o Téo volta ao normal pra todo mundo */
  ate: string;
  /** horários de início, ISO com -03:00 */
  horarios: string[];
  /** duração em minutos (texto pro Téo) */
  duracao?: number;
  /** telefones de teste (só dígitos) que podem usar ficha marcada como teste */
  telefones_teste?: string[];
}

export interface DiagLead {
  perfil: "perfil" | "sem_perfil" | "sem_ficha";
  ficha: {
    id: string;
    nome: string | null;
    email: string | null;
    imoveis_faixa: string | null;
    faturamento_faixa: string | null;
    dificuldade: string | null;
    meta_12m: string | null;
    decide_com: string | null;
    periodo: string | null;
  } | null;
  convidado: boolean;
  /** recebeu o convite DIRETO (16+ imóveis, Gusta 04/12 10h54): perfil já confirmado, sem formulário */
  direto: boolean;
}

/** Templates do convite direto (botões "Quero uma vaga" / "Agora não"): id no Unnichat do Téo e nomes. */
export const TPL_DIRETO = ["2271647186897609", "diag_convite_direto", "max_diag_convite_direto"];

export function diagAtivo(cfg: { diagnostico?: DiagConfig | null }): DiagConfig | null {
  const d = cfg.diagnostico;
  if (!d || !d.ate || !Array.isArray(d.horarios)) return null;
  return new Date(d.ate).getTime() > Date.now() ? d : null;
}

export async function diagDoLead(
  supabase: SupabaseClient,
  d: DiagConfig,
  telefone: string | null
): Promise<DiagLead | null> {
  const chave = chaveFone(telefone);
  if (!chave) return null;
  const teste = (d.telefones_teste ?? []).some((t) => chaveFone(t) === chave);
  const [{ data: convites }, { data: fichas }] = await Promise.all([
    supabase.from("diagnostico_convites").select("chave, template").eq("chave", chave).limit(1),
    supabase
      .from("diagnostico_fichas")
      .select("id, status, nome, email, imoveis_faixa, faturamento_faixa, dificuldade, meta_12m, decide_com, periodo, teste")
      .eq("whatsapp_chave", chave)
      .in("status", ["perfil", "sem_perfil"])
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const ficha = (fichas ?? []).find((f) => !f.teste || teste) ?? null;
  const convidado = (convites ?? []).length > 0;
  const direto = (convites ?? []).some((cv) => TPL_DIRETO.includes(String(cv.template ?? "")));
  if (!ficha && !convidado) return null;
  return {
    // Convite direto: o perfil já foi confirmado pela pré-seleção (não passa pelo formulário).
    perfil: direto ? "perfil" : ficha ? (ficha.status as "perfil" | "sem_perfil") : "sem_ficha",
    ficha: ficha
      ? {
          id: ficha.id as string,
          nome: ficha.nome as string | null,
          email: ficha.email as string | null,
          imoveis_faixa: ficha.imoveis_faixa as string | null,
          faturamento_faixa: ficha.faturamento_faixa as string | null,
          dificuldade: ficha.dificuldade as string | null,
          meta_12m: ficha.meta_12m as string | null,
          decide_com: ficha.decide_com as string | null,
          periodo: ficha.periodo as string | null,
        }
      : null,
    convidado,
    direto,
  };
}

// "2026-12-04T13:30:00-03:00" -> "2026-12-04T13:30" (horário de Brasília)
function localSP(iso: string): string {
  return new Date(iso)
    .toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .replace(" ", "T")
    .slice(0, 16);
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Data de hoje em Brasília (AAAA-MM-DD). */
function hojeSP(): string {
  return localSP(new Date().toISOString()).slice(0, 10);
}

/** "2026-12-07T11:00" -> "segunda 07/12 às 11:00"; se for hoje, "hoje às 13:30". */
export function rotuloDiag(local: string): string {
  const dia = local.slice(0, 10);
  const hora = local.slice(11, 16);
  if (dia === hojeSP()) return `hoje às ${hora}`;
  const d = new Date(`${dia}T12:00:00-03:00`);
  return `${DIAS[d.getUTCDay()]} ${dia.slice(8, 10)}/${dia.slice(5, 7)} às ${hora}`;
}

/** Horários livres (AAAA-MM-DDTHH:MM, Brasília): um lead por horário, 30 min de antecedência. */
export async function horariosDiag(supabase: SupabaseClient, d: DiagConfig, contactId: string): Promise<string[]> {
  const { data: marcados } = await supabase
    .from("diagnostico_agenda")
    .select("inicio, contact_id")
    .eq("status", "marcado");
  const ocupados = new Set(
    (marcados ?? []).filter((m) => m.contact_id !== contactId).map((m) => new Date(m.inicio as string).getTime())
  );
  return d.horarios
    .filter((h) => new Date(h).getTime() > Date.now() + 30 * 60_000)
    .filter((h) => !ocupados.has(new Date(h).getTime()))
    .map(localSP);
}

export async function agendadoDoLead(
  supabase: SupabaseClient,
  contactId: string
): Promise<{ inicio: string; meet_url: string | null } | null> {
  const { data } = await supabase
    .from("diagnostico_agenda")
    .select("inicio, meet_url")
    .eq("contact_id", contactId)
    .eq("status", "marcado")
    .gte("inicio", new Date(Date.now() - 2 * 3600_000).toISOString())
    .order("inicio", { ascending: true })
    .limit(1);
  return (data?.[0] as { inicio: string; meet_url: string | null } | undefined) ?? null;
}

export function blocoDiag(o: {
  lead: DiagLead;
  livres: string[];
  duracao: number;
  agendado: { inicio: string; meet_url: string | null } | null;
}): string {
  const f = o.lead.ficha;
  const ficha = f
    ? [
        `Ficha do formulário: ${f.nome ?? "?"}; imóveis ${f.imoveis_faixa ?? "?"}; faturamento ${f.faturamento_faixa ?? "?"}`,
        f.dificuldade ? `maior dificuldade: "${f.dificuldade}"` : null,
        f.meta_12m ? `meta em 12 meses: "${f.meta_12m}"` : null,
        f.decide_com ? `decide com: ${f.decide_com}` : null,
        f.periodo ? `prefere: ${f.periodo}` : null,
        f.email ? `e-mail da ficha: ${f.email}` : null,
      ]
        .filter(Boolean)
        .join("; ")
    : o.lead.direto
      ? "Recebeu o convite DIRETO (sem formulário): o perfil já está confirmado pela equipe."
      : "Ainda não preencheu o formulário.";
  const regras = [
    "# MODO DIAGNÓSTICO (vale acima de tudo, inclusive das regras de venda, de call com especialista e dos preços)",
    `Esta pessoa recebeu o convite pro *Diagnóstico da sua operação de temporada*: conversa de ${o.duracao} minutos, sem custo, por vídeo (sala do Teams, que grava a conversa), com o Fernando, sócio do Rômulo. O convite fala em 5 vagas, mas NUNCA diga que as vagas acabaram, esgotaram, lotaram ou que não há mais vaga, e nunca recuse ou encerre conversa por isso: continue respondendo e conduzindo todo mundo que responder.`,
    ficha,
    "- Nesta conversa você NÃO vende curso, NÃO fala de preço, garantia, mentoria, Alfaiate, Black, Anfitrião 5 Estrelas nem Gigantes, e NÃO oferece call com especialista do time (Flávio, Breno ou qualquer vendedor). Se perguntarem preço ou o que vem depois: \"o diagnóstico é sem custo; na conversa o Fernando olha os seus números e te mostra os caminhos\".",
    "- Nunca chame passar_para_humano nesta conversa. Dúvida que você não sabe responder: diga que vai confirmar com o Fernando e use anotar_ficha com a dúvida.",
  ];
  if (o.agendado) {
    regras.push(
      `- JÁ MARCADO: ${rotuloDiag(localSP(o.agendado.inicio))} (Brasília) com o Fernando.${o.agendado.meet_url ? ` Link: ${o.agendado.meet_url}` : " O link da sala do Teams sai por aqui em instantes, pelo sistema (não invente link)."} Pra remarcar, ofereça os horários livres abaixo e chame marcar_call com o novo; pra desmarcar, desmarcar_call.`
    );
  }
  if (o.lead.direto && !o.agendado) {
    regras.push(
      `- O convite tinha dois botões, "Quero uma vaga" e "Agora não". "Quero uma vaga" ou qualquer sim = já ofereça os horários (abaixo), sem pedir formulário nem fazer perguntas de qualificação. "Agora não" ou qualquer não = agradeça em UMA frase curta e encerre, sem insistir, sem oferecer outra coisa e sem mandar mais nada depois.`,
    );
  }
  if (o.lead.perfil === "perfil") {
    const hoje = hojeSP();
    const livresHoje = o.livres.filter((h) => h.slice(0, 10) === hoje);
    const livresDepois = o.livres.filter((h) => h.slice(0, 10) > hoje);
    const depois = livresDepois.length ? livresDepois.map(rotuloDiag).join(", ") : null;
    regras.push(
      `- A ficha TEM o perfil. Ofereça DOIS horários livres de HOJE de cada vez (os mais próximos) e pergunte qual fica melhor. ${f?.decide_com ? `Quem decide junto já está na ficha (${f.decide_com}): quando a pessoa escolher o horário, convide essa pessoa pra entrar na conversa também, no mesmo link, e passe em decide_com.` : `Quando a pessoa escolher o horário, ANTES de marcar pergunte: "Alguém decide junto com você sobre a operação, sócio ou cônjuge? Se sim, vale ele(a) entrar na conversa também, no mesmo link." Só depois da resposta chame marcar_call, com decide_com = o que ela respondeu (nome e relação, e se vai entrar; ou "decide sozinha").`} Aí chame marcar_call com o horário exato (AAAA-MM-DDTHH:MM), o nome e o e-mail da ficha (se não tiver e-mail, peça o e-mail pra mandar o convite; se a pessoa não quiser dar, marque mesmo assim com email vazio, o link vai por aqui). Um lead por horário. Depois de marcar, confirme dia e hora e diga que o link da sala do Teams chega por aqui em seguida (no celular precisa do app Microsoft Teams, grátis, entra como convidado), e que você lembra 1 hora antes.`,
      `- Horários livres de HOJE com o Fernando (Brasília): ${livresHoje.length ? livresHoje.map((h) => h.slice(11)).join(", ") : "NENHUM livre agora"}. Hoje tem prioridade: ofereça primeiro os de hoje.`,
      depois
        ? `- Se a pessoa não puder hoje (ou não tiver mais horário livre hoje): ofereça ${depois} (Brasília), dizendo o dia com todas as letras. Se ela topar, chame marcar_call com o horário exato (${livresDepois.join(", ")}).`
        : "- Não há horário livre depois de hoje na agenda do diagnóstico.",
      `- Se ${depois ? "esse também não der" : "hoje não der ou não tiver horário livre"} (ou ela pedir outro dia): não invente horário e não ofereça outro. Pergunte o dia e o período que ficam bons, diga que a equipe volta por aqui pra marcar com ela, e chame marcar_call com horario "outro_dia" e no resumo o dia/período que a pessoa pediu.`
    );
  } else if (o.lead.perfil === "sem_perfil") {
    regras.push(
      "- A ficha NÃO tem o perfil das vagas deste diagnóstico (é pra operações maiores). Agradeça com carinho, diga que as 5 vagas são pra operações de um tamanho específico e que a equipe vai te mostrar o melhor caminho pro seu momento. Não marque diagnóstico, não ofereça call e não fale de preço. Use anotar_ficha com \"diagnóstico sem perfil: seguir com o Anfitrião 5 Estrelas depois\"."
    );
  } else {
    regras.push(
      `- Ainda não tem ficha. Se a pessoa quer a vaga, peça pra preencher o formulário (2 minutos): https://link.canaldoanfitriao.com.br/diagnostico?utm_source=whatsapp&utm_medium=teo&utm_campaign=diagnostico&utm_content=conversa . Assim que a ficha cair com o perfil, você oferece os horários. Não ofereça horário antes da ficha.`
    );
  }
  return regras.join("\n");
}

/** marcar_call no modo diagnóstico: grava em diagnostico_agenda; o robô do Foley cria a agenda e manda o link. */
export async function marcarDiag(
  supabase: SupabaseClient,
  d: DiagConfig,
  c: { contact_id: string; nome: string | null; telefone: string | null },
  lead: DiagLead,
  args: { horario: string; email: string; resumo: string; nome?: string; decide_com?: string }
): Promise<string> {
  const h = args.horario.trim();
  const nome = (args.nome ?? "").trim() || lead.ficha?.nome || c.nome || null;
  if (/^outro/i.test(h)) {
    await supabase.from("diagnostico_agenda").insert({
      contact_id: c.contact_id,
      nome,
      telefone: c.telefone,
      email: args.email?.trim() || lead.ficha?.email || null,
      ficha_id: lead.ficha?.id ?? null,
      status: "outro_dia",
      pedido: args.resumo,
    });
    return "Anotado o pedido de outro dia. Diga que a equipe volta por aqui pra marcar com ela; não confirme horário nenhum.";
  }
  if (lead.perfil !== "perfil") {
    return "Esta pessoa ainda não tem ficha com perfil: não marque. Peça o formulário (ou, se sem perfil, siga a instrução do modo diagnóstico).";
  }
  const livres = await horariosDiag(supabase, d, c.contact_id);
  const horario = h.slice(0, 16);
  if (!livres.includes(horario)) {
    return `Esse horário não está livre. Livres agora: ${livres.map(rotuloDiag).join(", ") || "nenhum"}.`;
  }
  // Gusta 04/12 14h26: convite direto pula o formulário (pergunta 12, "Quem decide com você?").
  // Sem resposta da ficha, o Téo pergunta antes de marcar; sem isso, não marca.
  const { data: antes } = await supabase
    .from("diagnostico_agenda")
    .select("decide_com")
    .eq("contact_id", c.contact_id)
    .not("decide_com", "is", null)
    .order("criado_em", { ascending: false })
    .limit(1);
  const decideCom =
    (args.decide_com ?? "").trim() || lead.ficha?.decide_com?.trim() || String(antes?.[0]?.decide_com ?? "").trim();
  if (!decideCom) {
    return 'Ainda não marquei: falta perguntar quem decide junto. Pergunte "Alguém decide junto com você sobre a operação, sócio ou cônjuge? Se sim, vale ele(a) entrar na conversa também, no mesmo link." e chame marcar_call de novo com decide_com (ou "decide sozinha").';
  }
  if (!nome) return "Ainda não marquei: falta o nome. Pergunte como a pessoa se chama e chame marcar_call de novo com nome.";
  const email = (args.email ?? "").trim().toLowerCase() || lead.ficha?.email?.toLowerCase() || null;
  // Remarcação: a nova substitui a antiga (o robô apaga os eventos da antiga).
  await supabase
    .from("diagnostico_agenda")
    .update({ status: "cancelado", cancelado_em: new Date().toISOString() })
    .eq("contact_id", c.contact_id)
    .eq("status", "marcado");
  const { error } = await supabase.from("diagnostico_agenda").insert({
    contact_id: c.contact_id,
    nome,
    telefone: c.telefone,
    email,
    ficha_id: lead.ficha?.id ?? null,
    inicio: `${horario}:00-03:00`,
    status: "marcado",
    pedido: args.resumo,
    decide_com: decideCom,
  });
  if (error) {
    return /duplicate|unique/i.test(error.message)
      ? `Esse horário acabou de ser ocupado. Livres agora: ${(await horariosDiag(supabase, d, c.contact_id)).map(rotuloDiag).join(", ") || "nenhum"}.`
      : `Não consegui marcar (${error.message}). Diga que vai confirmar o horário com o Fernando e já retorna.`;
  }
  return `Marcado: ${rotuloDiag(horario)} (Brasília) com o Fernando, ${d.duracao ?? 45} minutos. Confirme e diga que o link da sala do Teams chega por aqui em instantes (o sistema manda; não escreva link nenhum) e que você lembra 1 hora antes.`;
}

export async function desmarcarDiag(supabase: SupabaseClient, contactId: string, motivo: string): Promise<string> {
  const { data } = await supabase
    .from("diagnostico_agenda")
    .update({ status: "cancelado", cancelado_em: new Date().toISOString(), pedido: motivo })
    .eq("contact_id", contactId)
    .eq("status", "marcado")
    .select("id");
  return data?.length
    ? "Desmarcado. O horário foi liberado (o sistema tira da agenda). Não fale de e-mail nem de convite de cancelamento: só confirme que desmarcou."
    : "Não havia diagnóstico marcado.";
}
