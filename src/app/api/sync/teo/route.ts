import { createHash } from "node:crypto";
import { ocupadosDosVendedores, ocupadosOutlook, type Ocupado } from "@/lib/agenda-externa";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { graphToken } from "@/lib/graph";
import { notificarCall } from "@/lib/push";
import {
  anotar,
  enviarTexto,
  historico,
  imersaoPendente,
  ouvirAudios,
  verImagens,
  revisarAcompanhamento,
  rodarTeo,
  unnichat,
  type LeadTeo,
  type MsgUnnichat,
  type RevisaoAcompanhamento,
} from "@/lib/teo";
import { varrerConvitesDiag } from "@/lib/teo-diag-varredura";
import { varrerAdz } from "@/lib/teo-adz";
import { agendadoDoLead, blocoDiag, desmarcarDiag, diagAtivo, diagDoLead, horariosDiag, marcarDiag, type DiagConfig } from "@/lib/teo-diagnostico";

// Téo, versão 1: roda a cada minuto (cron da Vercel). Para cada conversa
// inscrita em teo_conversas:
//  - "novo": se a janela de 24h está aberta, abre a conversa; se fechou,
//    manda o template de abertura uma vez e espera a resposta;
//  - "em_conversa": se a última mensagem é do lead (e ainda não foi tratada),
//    espera ~25s (o lead costuma mandar várias seguidas) e responde;
//  - "humano"/"encerrado": não faz nada.
// Botão de desligar: teo_config.ligado = false.

export const maxDuration = 300;

const ORCAMENTO_MS = 240_000;
const PARALELO = 3;
const ESPERA_MS = 25_000; // junta mensagens seguidas do lead antes de responder
// Contato antigo de vendedor que volta a escrever: tempo pro vendedor responder
// antes de o Téo entrar (Fernando, 18/11: "o Téo atravessou o Breno").
const ESPERA_VENDEDOR_MS = 5 * 60_000;
const JANELA_MS = 23.5 * 3600_000;

interface Conversa {
  contact_id: string;
  nome: string | null;
  telefone: string | null;
  estado: string;
  ultima_msg_tratada: string | null;
  respostas: number;
  ficha: string | null;
  template_em: string | null;
  criado_em: string;
  formulario: Record<string, string> | null;
  formulario_em: string | null;
  motivo_humano: string | null;
  followup_etapa: number;
  silencio_desde: string | null;
  followup_em: string | null;
  black_passou_em?: string | null;
  black_vendedor?: string | null;
  black_retomou_em?: string | null;
  /** Transferência pro Téo no Unnichat (migração 0186): o que o vendedor escreveu antes disso não devolve a conversa pra ele. */
  transferido_teo_em?: string | null;
  /** Teste de venda direta: true = o Téo vende este lead até o fim, sem call. */
  venda_teo?: boolean | null;
  /** Cupom pedido "à equipe": o Téo volta com a condição em cupom_em. */
  cupom_pendente?: CupomPedido | null;
  cupom_em?: string | null;
  /** Atendido na venda direta: continua com o Téo até aqui (migration 0096). */
  venda_direta_ate?: string | null;
  /** Último erro (ex.: "template 400: …" quando a abertura falhou). */
  erro?: string | null;
  /** Volta combinada (voltar_no_dia): o Téo retoma neste dia de manhã com os horários do dia (migration 0131). */
  call_retorno_em?: string | null;
}

/** Degrau da escada de cupons (teo_config.cupons). */
interface Cupom {
  codigo: string;
  produto: string;
  degrau: number;
  para: string;
  quando: string;
  condicao: string;
  link: string | null;
  /** Bônus (sem baixar o preço): o time libera depois da compra. */
  bonus?: boolean;
  /** Pra quem vale: aluno confirmado (inclui imersão e Encontro), aluno de curso
   * (comprou curso ou tem tag de aluno), não aluno ou todos (padrão). */
  publico?: "aluno" | "aluno_curso" | "nao_aluno" | "todos";
}
interface CupomPedido {
  codigo: string;
  produto: string;
  degrau: number;
  condicao: string;
  link: string | null;
  bonus?: boolean;
  motivo: string;
  pedido_em: string;
  /** A "equipe" respondeu: daqui em diante a condição está aprovada pra ela. */
  respondida_em?: string | null;
  /** Condição oferecida por modelo ("me dá o seu ok que eu peço pro meu
   * supervisor", Fernando, 25/11): o pedido só começa a contar quando o lead
   * responde; aí o Téo diz que vai pedir e volta com ela em CUPOM_ESPERA_MS. */
  esperar_ok?: boolean;
}

const CAMPOS_CONVERSA =
  "contact_id, nome, telefone, estado, ultima_msg_tratada, respostas, ficha, template_em, criado_em, formulario, formulario_em, motivo_humano, followup_etapa, silencio_desde, followup_em, black_passou_em, black_vendedor, black_retomou_em, transferido_teo_em, venda_teo, cupom_pendente, cupom_em, venda_direta_ate, erro, call_retorno_em";

interface Config {
  ligado: boolean;
  horarios: string[] | null;
  /** horarios: grade própria do vendedor (mesmo formato de teo_config.horarios);
   * sem ela, vale a grade global. Gusta, 10/12: Flávio 8h-17h, Breno 10h-19h. */
  vendedores: {
    nome: string;
    email: string;
    atendente_id: string;
    sala?: string | null;
    horarios?: string[] | null;
    /** Minutos mínimos entre o início de duas calls do vendedor (padrão
     * INTERVALO_PADRAO_MIN). Muda sem deploy. */
    intervalo_min?: number | null;
    /** Links .ics (endereço secreto iCal do Google Agenda) da agenda onde o
     * vendedor marca call por conta própria: evento ocupado bloqueia o
     * horário no Téo (Gusta, 10/12). Sem link = nada muda. */
    agendas_ics?: string[] | null;
  }[] | null;
  /** Distância mínima entre calls do mesmo vendedor pra quem não tem a sua
   * (vendedores[].intervalo_min). Opcional: sem a coluna, vale o padrão. */
  intervalo_min?: number | null;
  auto_inscrever_ate: string | null;
  /** Modo Black: até quando vale (null = desligado). */
  black_ate?: string | null;
  /** Teste de venda direta do Téo: a cada N leads que vão pra call, o próximo
   * lead novo o Téo vende sozinho (null = desligado). Conta desde venda_teo_desde. */
  venda_teo_a_cada?: number | null;
  venda_teo_desde?: string | null;
  /** Venda direta do dia: até quando todo lead sem especialista é do Téo, sem call (null = desligado). */
  venda_direta_ate?: string | null;
  /** Escada de cupons na venda por mensagem (com o "vou confirmar com a equipe"). */
  cupons?: Cupom[] | null;
  contexto: string;
  precos: string | null;
  instrucoes_extras: string | null;
  max_respostas: number;
  atendente_id: string | null;
  template_abertura_id: string | null;
  template_lembrete_id?: string | null;
  /** Liberação do horário de quem não confirma a call (migração 0145; padrão ligado). */
  liberar_sem_confirmacao?: boolean | null;
  /** Template de utilidade do aviso de horário liberado ({{1}} nome, {{2}} quando, {{3}} vendedor). */
  template_liberada_id?: string | null;
  tag_teo_id: string | null;
  followup_horas: number[] | null;
  followup_templates: string[] | null;
  /** Corpo de cada modelo de acompanhamento, na mesma ordem ({{1}} = primeiro nome), pra revisão ler (migration 0147). */
  followup_textos?: string[] | null;
  teams_tenant_id: string | null;
  teams_client_id: string | null;
  teams_organizador: string | null;
  /** id (objeto do Entra) do organizador; a API de reuniões online pede o id */
  teams_organizador_id?: string | null;
  /** Diagnóstico com o Fernando (migração 0176): liga sem deploy */
  diagnostico?: DiagConfig | null;
  /** Vácuo do vendedor (migração 0184): o lead escreveu pro vendedor e ficou
   * sem resposta em 30 min úteis; o Téo responde sem tirar a conversa dele. */
  vacuo_vendedor?: VacuoConfig | null;
}

interface VacuoConfig {
  /** desligado | teste (só os contatos da lista) | ligado */
  modo?: "desligado" | "teste" | "ligado";
  contatos?: string[] | null;
  /** Minutos úteis de espera (padrão 30). */
  espera_min?: number | null;
}

const CAMPOS_PESQUISA: Record<string, string> = {
  "numero-imoveis": "imóveis",
  faturamento: "faturamento",
  "tipo-imovel": "tipo de imóvel",
  dificuldade: "maior dificuldade",
};

function limpa(v: unknown): string {
  const s = Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "";
  return s
    .replace(/^\[|\]$/g, "")
    .replace(/"/g, "")
    .replace(/(^|,\s*)\d+_/g, "$1")
    .trim();
}

// Campos do formulário de inscrição do site (merge fields do Mailchimp) que o
// Téo usa pra não perguntar de novo.
const CAMPOS_FORMULARIO: Record<string, string> = {
  NIMOVEIS: "imóveis",
  MMERGE16: "faturamento mensal",
};

async function buscarFormulario(email: string): Promise<Record<string, string> | null> {
  const key = process.env.MAILCHIMP_API_KEY;
  const lista = process.env.MAILCHIMP_LIST_ID;
  const dc = key?.split("-")[1];
  if (!key || !lista || !dc) return null;
  const hash = createHash("md5").update(email.trim().toLowerCase()).digest("hex");
  const res = await fetch(
    `https://${dc}.api.mailchimp.com/3.0/lists/${lista}/members/${hash}?fields=merge_fields`,
    { headers: { Authorization: `Basic ${Buffer.from(`x:${key}`).toString("base64")}` } }
  );
  if (res.status === 404) return {};
  if (!res.ok) return null;
  const j = (await res.json().catch(() => null)) as { merge_fields?: Record<string, unknown> } | null;
  const out: Record<string, string> = {};
  for (const [tag, rot] of Object.entries(CAMPOS_FORMULARIO)) {
    const v = String(j?.merge_fields?.[tag] ?? "").trim();
    if (v) out[rot] = v;
  }
  return out;
}

// Respostas do formulário, guardadas na conversa. Busca uma vez; se veio vazio
// logo que o lead entrou (o Mailchimp pode atrasar), tenta de novo depois de
// 10 min, até 2h depois da inscrição.
async function formularioDaConversa(
  supabase: SupabaseClient,
  c: Conversa,
  email: string | null
): Promise<Record<string, string>> {
  const atual = c.formulario;
  const vazio = !atual || Object.keys(atual).length === 0;
  const tentarDeNovo =
    vazio &&
    (!c.formulario_em ||
      (Date.now() - new Date(c.formulario_em).getTime() > 10 * 60_000 &&
        Date.now() - new Date(c.criado_em).getTime() < 2 * 3600_000));
  if (!email || !tentarDeNovo) return atual ?? {};
  const novo = await buscarFormulario(email).catch(() => null);
  if (novo === null) return atual ?? {};
  await supabase
    .from("teo_conversas")
    .update({ formulario: novo, formulario_em: new Date().toISOString() })
    .eq("contact_id", c.contact_id);
  return novo;
}

async function carregarLead(supabase: SupabaseClient, c: Conversa): Promise<LeadTeo> {
  const { data } = await supabase
    .from("leads")
    .select("name, created_at, extra, email")
    .eq("unnichat_id", c.contact_id)
    .maybeSingle();
  const extra = (data?.extra ?? {}) as Record<string, unknown>;
  const respostas: Record<string, string> = {};
  for (const [k, rot] of Object.entries(CAMPOS_PESQUISA)) {
    const v = limpa(extra[k]);
    if (v) respostas[rot] = v;
  }
  const tags = Array.isArray(extra.tags) ? (extra.tags as unknown[]).map(String) : [];
  const formulario = await formularioDaConversa(supabase, c, data?.email ?? null);
  return {
    nome: data?.name ?? null,
    criadoEm: data?.created_at ?? null,
    respostas,
    tags,
    formulario,
    email: data?.email ?? (await emailDoContato(supabase, c)),
  };
}

// E-mail que já temos do contato fora do cadastro do lead (disparo, compra na
// Eduzz ou na TMB, lead pelo telefone): o Téo não pede e-mail de quem já
// comprou (Fernando, 18/11: "vai buscar a porra do email").
async function emailDoContato(supabase: SupabaseClient, c: Conversa): Promise<string | null> {
  const { data, error } = await supabase.rpc("teo_email_do_contato", { p_contact: c.contact_id, p_telefone: c.telefone });
  if (error) return null;
  return typeof data === "string" && data.includes("@") ? data : null;
}

async function log(supabase: SupabaseClient, note: string, body: Record<string, unknown>) {
  await supabase.from("webhook_log").insert({ source: "teo", note, body });
}

// ---------- modo Black ----------

function blackAtiva(cfg: Config): boolean {
  return Boolean(cfg.black_ate && new Date(cfg.black_ate).getTime() > Date.now());
}

// Fim de semana do time de vendas (Brasília): de sexta 23h até domingo 23h59.
// O próximo plantão é só segunda 9h; quem atende é o Téo (Fernando, 16/11:
// "eles não trabalham de fds").
function fimDeSemana(ms = Date.now()): boolean {
  const sp = new Date(ms - 3 * 3600_000);
  const d = sp.getUTCDay();
  return d === 6 || d === 0 || (d === 5 && sp.getUTCHours() >= 23);
}

// Vendedores de plantão na Black: de segunda a sexta, das 9h às 23h de Brasília.
function plantaoBlack(): boolean {
  if (fimDeSemana()) return false;
  const h = new Date(Date.now() - 3 * 3600_000).getUTCHours();
  return h >= 9 && h < 23;
}

// Motivos de passagem que, na Black, vão pro vendedor. No fim de semana o Téo
// anota pro time e segue com a conversa; segunda 9h vai pro vendedor.
const MOTIVOS_DO_VENDEDOR = ["black", "pediu_humano", "preco", "comprar"];

const ALUNO_TAG = /^(aluno|alunoa5e|aluno-a5e|aluno-gigantes|aluno-geral|alunos-a5e|gigantes-\d|comprou:)/i;
const ESPERA_BLACK_MS = 10 * 60_000;

// Compra de curso que dá condição de aluno na Black: os cursos do combo e a
// Black passada. Ingresso de Encontro e imersão não contam.
const CURSO_RE = /(anfitri[aã]o 5 estrelas|gigantes da temporada|subloca|booking|black friday hist|decora[cç][aã]o|fotografia)/i;
const NAO_CURSO_RE = /(encontro|imers[aã]o|ingresso)/i;
// Quem é aluno pra condição da Black (live de 05/11, Rômulo e Fernando, com o
// slide): quem já comprou material educacional: imersão (ao vivo ou gravação),
// Anfitrião 5 Estrelas (inclusive a renovação), Sublocação, Gigantes, ingresso
// de qualquer Encontro, Booking, a Black passada, Decoração, Fotografia.
// Do resto, só o Airbnb do Zero conta (Fernando, 14/11); adesivo, Piloto
// Automático e Checklist não. Até 14/11 imersão e Encontro ficavam de fora (erro: a
// Evelyn, do 4º Encontro VIP, ouviu o preço de não aluno). O Max continua só
// pra curso (CURSO_RE sem NAO_CURSO_RE).
const ALUNO_COMPRA_RE = /(anfitri[aã]o 5 estrelas|gigantes|subloca|booking|black friday hist|decora[cç][aã]o|fotografia|imers[aã]o|encontro|airbnb do zero)/i;
const ehCurso = (produto: string) => CURSO_RE.test(produto) && !NAO_CURSO_RE.test(produto);
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;

// E-mail do cadastro e os que o lead mandou na conversa (no máximo 5).
function emailsDaConversa(cadastro: string | null, msgs: MsgUnnichat[]): string[] {
  const achados = new Set<string>();
  if (cadastro?.includes("@")) achados.add(cadastro.trim().toLowerCase());
  for (const m of msgs) {
    if (m.senderBy !== "contact" || !m.message) continue;
    for (const e of m.message.match(EMAIL_RE) ?? []) achados.add(e.toLowerCase().replace(/\.$/, ""));
  }
  return [...achados].slice(-5);
}

// Quem tem o Max (assistente de IA): comprou a Black, o Anfitrião 5 Estrelas ou o Gigantes.
// "Max - Concierge do Anfitrião": o Max avulso (Eduzz 3152952, 16/11).
const MAX_RE = /(anfitri[aã]o 5 estrelas|gigantes da temporada|black friday hist|concierge do anfitri)/i;
const MAX_TAG = /^(alunoa5e|aluno-a5e|alunos-a5e|aluno-gigantes|gigantes-\d)/i;
const AVISO_MAX =
  "ASSISTENTE DE IA (este lead já comprou a Black, o Anfitrião 5 Estrelas, o Gigantes ou o Max avulso; vale acima da regra de suporte dos ajustes do dono): se ele perguntar do assistente de IA, responda direto, sem passar pro suporte: é o Max, o concierge. Ele fica no grupo de WhatsApp dos alunos e dá pra chamar ele no privado pelo +55 11 93619-5525. Dúvida de aluno sobre anúncio, preço e aulas é com ele. Login, senha, cobrança e outros problemas de acesso continuam com o suporte (WhatsApp +55 11 92522-1376).";

// Mapa de aulas e anexos do Anfitrião 5 Estrelas e do Gigantes (support_docs,
// o mesmo que o suporte consulta). Vai no prompt do Téo (Fernando, 16/11: "o
// Téo precisa ter acesso a todo o conteúdo do curso"; ele não sabia do
// Checklist - Itens essenciais). Guardado 15 min na memória da função.
let mapasCache: { em: number; texto: string | null } | null = null;
async function mapasDosCursos(supabase: SupabaseClient): Promise<string | null> {
  if (mapasCache && Date.now() - mapasCache.em < 15 * 60_000) return mapasCache.texto;
  const { data, error } = await supabase
    .from("support_docs")
    .select("slug, conteudo")
    .in("slug", ["mapa-a5e", "mapa-gigantes"])
    .order("slug");
  if (error) return mapasCache?.texto ?? null;
  const texto = (data ?? []).map((d) => String(d.conteudo).trim()).filter(Boolean).join("\n\n") || null;
  mapasCache = { em: Date.now(), texto };
  return texto;
}

// Max (o assistente de IA dos alunos). Fernando, 14/11: "se a pessoa já é
// aluna, pergunta se já está usando o Max; se não está, usa ele, a galera tá
// pirando". E na Black ele vem junto com a comunidade: vira estímulo.
const AVISO_PERGUNTE_MAX =
  "MAX: este lead é aluno. Uma vez na conversa, numa frase e sem atrasar a oferta (pode ir no fim de uma mensagem que já tinha outra coisa), pergunte se ele já está usando o Max, o assistente de IA dos alunos. Se não estiver, recomende com entusiasmo (\"a galera tá amando, vale muito a pena\") e passe o número: +55 11 93619-5525. Se ele disser que não tem acesso (ex-aluno), ofereça os 30 minutos de presente com o Max (seção \"O Max de presente\") e use como estímulo do upgrade: na Black ele tem o Max por 4 anos, junto com os 4 anos de comunidade. Se nesta conversa você já falou do Max, não repita. Se ele acabou de comprar nesta conversa, não fale do Max junto com a confirmação da compra: espere ele contar que conseguiu entrar no curso (ou voltar com uma dúvida do imóvel) e apresente aí, quando ele já tem o que perguntar.";

// Já tem o Gigantes? Em 14/11 o Téo ofereceu o Gigantes como novidade a um
// aluno do disparo que já tinha comprado (10 dos 97 da onda 1 têm o Gigantes).
const GIGANTES_RE = /gigantes/i;
// Regra do Fernando (14/11): quem comprou o Anfitrião 5 Estrelas ou comprou ou
// renovou o Gigantes de outubro pra frente faz a Black por R$ 1.997 (cupom
// BFR5H3U5XS, que substituiu o UPGRADE1997 em 14/11: código difícil de adivinhar,
// 50 usos, criado com validade até 30/11 na Eduzz; oferta 335668 na TMB), mas só se pedir.
// A Black segue sem data de fim (Fernando, 05/12): o Téo não fala em prazo; a validade
// dos cupons é estendida na Eduzz.
// A renovação do Anfitrião 5 Estrelas (R$ 997) entra com o mesmo nome do curso
// e não conta: pra essa vale a devolução dos R$ 997 do bloco de upgrade.
const COMPRA_RECENTE_DESDE = new Date("2026-10-01T03:00:00Z").getTime();
const CURSO_COM_DIREITO_RE = /(anfitri[aã]o 5 estrelas|gigantes)/i;
const UPGRADE_1997 = {
  pix: "https://sun.eduzz.com/Q9N54JR101?cupom=BFR5H3U5XS&p=1",
  cartao: "https://sun.eduzz.com/Q9N54JR101?cupom=BFR5H3U5XS",
  boleto: "https://pay.tmb.com.br/CANALDOANFIT/SI1335668ZZ",
};

// Próximo dia útil às 10h de Brasília (UTC-3, sem horário de verão) depois de
// `ms`: domingo 14h → segunda 10h; sexta 18h → segunda 10h.
function proximoDiaUtil10h(ms: number): number {
  const BR = 3 * 3600_000;
  const d = new Date(ms - BR);
  d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 10) + BR;
}

function dataBr(quando: string): string {
  return new Date(quando).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function avisoCompraRecente(c: { produto: string; quando: string }, utm: string): string {
  const data = dataBr(c.quando);
  return [
    `COMPRA RECENTE (${c.produto}, paga em ${data}, de outubro pra frente): existe uma condição pra este lead, mas SÓ SE ELE PEDIR (pedir pra abater o que pagou, dizer que acabou de comprar, renovar ou ainda está pagando, ou pedir condição melhor por isso). Vale acima da objeção "acabei de comprar" do bloco de upgrade.`,
    `A condição (regra do Fernando): a Black inteira por R$ 1.997 à vista ou 12x de R$ 199,70 no cartão (o cupom já vai no link). Nunca ofereça nem mencione por conta própria; até ele pedir, a condição é a de aluno, R$ 4.997. É condição individual: não diga que é pra todo mundo nem que existe cupom aberto.`,
    `Se ele pedir, confirme com naturalidade (quem comprou de outubro pra frente tem esse abatimento) e mande o link da forma de pagamento que ele escolher: Pix ${linkComUtm(UPGRADE_1997.pix, utm)} · Cartão ${linkComUtm(UPGRADE_1997.cartao, utm)} · Boleto parcelado na TMB ${linkComUtm(UPGRADE_1997.boleto, utm)} (12x de R$ 206,54 com o financiamento do boleto). Garantia de 7 dias, como na Black. Anote na ficha "Black por R$ 1.997 (cupom de upgrade): comprou ${c.produto} em ${data}".`,
  ].join(" ");
}

// Fernando (14/11, 18h): "Oferece logo 2997 pra quem tem gigantes". Cupom
// BFQCQHN547 na Eduzz (R$ 8.997 → R$ 2.997, conferido no checkout em 14/11).
// Boleto: oferta 335692 da TMB (criada e conferida em 14/11, ~19h20), no padrão
// da de R$ 1.997: entrada + 11x de R$ 309,96 com o financiamento do boleto.
const GIGANTES_2997_LINKS: { pix: string; cartao: string; boleto: string | null } | null = {
  pix: "https://sun.eduzz.com/Q9N54JR101?cupom=BFQCQHN547&p=1",
  cartao: "https://sun.eduzz.com/Q9N54JR101?cupom=BFQCQHN547",
  boleto: "https://pay.tmb.com.br/CANALDOANFIT/1D8335692O9",
};

const GIGANTES_2997_ATIVA = false;
function avisoJaTemGigantes(temCompraRecente: boolean, utm: string): string {
  const fechar = GIGANTES_2997_LINKS
    ? `Quando ele topar, mande o link da forma de pagamento que ele escolher: Pix ${linkComUtm(GIGANTES_2997_LINKS.pix, utm)} · Cartão ${linkComUtm(GIGANTES_2997_LINKS.cartao, utm)}${GIGANTES_2997_LINKS.boleto ? ` · Boleto parcelado na TMB ${linkComUtm(GIGANTES_2997_LINKS.boleto, utm)} (12x de R$ 309,96 com o financiamento do boleto, a primeira como entrada)` : ""}. O cupom já vai no link (não diga o código). Nunca mande o link de aluno de R$ 4.997 pra ele.${GIGANTES_2997_LINKS.boleto ? "" : ' Boleto parcelado nesse valor ainda não tem link: se ele quiser boleto, diga que o link chega por aqui em instantes e chame passar_para_humano (motivo "black") com "Black por R$ 2.997 no boleto (já é do Gigantes)".'}`
    : 'Ainda não existe link nesse valor: quando ele topar (ou perguntar como paga), diga que o link chega por aqui em instantes e chame passar_para_humano (motivo "black") com "Black por R$ 2.997 (já é do Gigantes, condição do Fernando), forma de pagamento: X". Nunca mande o link de aluno de R$ 4.997 pra ele.';
  return [
    "JÁ É ALUNO DO GIGANTES (compra confirmada no sistema): não ofereça o Gigantes como novidade nem diga que o Gigantes é a fase dele.",
    "CONDIÇÃO DELE (Fernando, 14/11: \"oferece logo 2997 pra quem tem Gigantes\"; vale acima do preço de aluno do aviso do disparo e do bloco de upgrade): a Black inteira por R$ 2.997 à vista ou 12x de R$ 299,70. A venda segue por permissão como no roteiro (o preço só quando ele pedir), mas o primeiro preço que ele ouve já é este: nunca passe R$ 4.997 antes nem espere ele reclamar. Numa mensagem curta: \"pra quem já é do Gigantes, sai R$ 2.997 à vista ou 12x de R$ 299,70\", com no máximo uma comparação (aluno paga R$ 4.997), a garantia de 7 dias e o link. " + fechar,
    "A narrativa: 1. O Gigantes dele vira vitalício. O Gigantes avulso é 1 ano de acesso e de comunidade e depois renova a R$ 1.997 por ano: ficar mais 4 anos renovando dá R$ 7.988, só pra isso. Na Black, por R$ 2.997 uma vez, o curso fica vitalício (nunca mais renova) e ele leva 4 anos das duas comunidades. Se o acesso dele já venceu, a Black traz o Gigantes e o grupo de volta. 2. O que ele ainda não tem, escolhido pelo caso dele (um ou dois, nunca a lista inteira): Sublocação (crescer sem comprar imóvel), Booking (depender menos do Airbnb), Decoração Estratégica e Fotografia Prática (anúncio que chama atenção e diária maior), o Anfitrião 5 Estrelas se ele não tiver, a comunidade do Anfitrião 5 Estrelas, as gravações dos 4 Encontros, o Max (o assistente de IA) por 4 anos e o ingresso do Encontro de 2027 (só pros 100 primeiros).",
    "Se ele comparar com o que pagou no Gigantes, concorde: sai bem abaixo, vitalício e com tudo junto. Se nesta conversa você já passou outro preço (R$ 4.997), corrija com naturalidade: pra quem já é do Gigantes, a condição é R$ 2.997.",
    "Se ainda travar no preço: R$ 2.997 já é a condição especial dele; trate a objeção (a parcela de R$ 299,70 cabe numa diária) e não use os cupons da escada de aluno (eles dão mais caro que isso).",
    temCompraRecente
      ? "Se ele pedir pra abater o que pagou: siga o aviso COMPRA RECENTE (R$ 1.997, só se pedir)."
      : "Abatimento do que pagou no Gigantes não existe pra ele (a compra é anterior a outubro): a condição dele é R$ 2.997. Se ele disser que comprou ou renovou de outubro pra frente (talvez com outro e-mail), chame passar_para_humano (motivo \"black\") pra o especialista conferir.",
  ].join(" ");
}

// Compras pagas do lead na Eduzz pelo e-mail ou pelo telefone (RPC
// teo_compras_do_lead, migration 0091): muito lead chega sem e-mail no cadastro.
async function acharCompraDeCurso(
  supabase: SupabaseClient,
  emails: string[],
  telefone: string | null,
  re: RegExp = ALUNO_COMPRA_RE,
  excluir: RegExp | null = null
): Promise<{ email: string; produto: string } | null> {
  if (!emails.length && !telefone) return null;
  const { data, error } = await supabase.rpc("teo_compras_do_lead", { p_emails: emails, p_telefone: telefone });
  if (error) throw error;
  const linhas = (data ?? []) as { email: string | null; produto: string | null }[];
  const achadas = linhas.filter((s) => re.test(s.produto ?? "") && !(excluir && excluir.test(s.produto ?? "")));
  // Curso primeiro: imersão, Encontro ou Airbnb do Zero só se não houver curso.
  const curso = achadas.find((s) => ehCurso(s.produto ?? "")) ?? achadas[0];
  return curso ? { email: String(curso.email ?? "").toLowerCase(), produto: String(curso.produto) } : null;
}

// Gigantes e compra recente com direito ao cupom de upgrade (R$ 1.997). Imersão, Encontro,
// ingresso e renovação com "Renovação" no nome não contam. No Anfitrião 5
// Estrelas, a renovação de R$ 997 tem o mesmo nome do curso: só o valor separa
// (parcela de compra parcelada conta; R$ 997 cheio, não).
async function comprasDoUpgrade(
  supabase: SupabaseClient,
  emails: string[],
  telefone: string | null
): Promise<{ temGigantes: boolean; recente: { produto: string; quando: string } | null }> {
  if (!emails.length && !telefone) return { temGigantes: false, recente: null };
  const { data, error } = await supabase.rpc("teo_compras_do_lead", { p_emails: emails, p_telefone: telefone });
  if (error) throw error;
  const linhas = ((data ?? []) as { email: string | null; produto: string | null; quando: string | null }[])
    .filter((s) => CURSO_COM_DIREITO_RE.test(s.produto ?? "") && !NAO_CURSO_RE.test(s.produto ?? ""))
    .sort((a, b) => new Date(b.quando ?? 0).getTime() - new Date(a.quando ?? 0).getTime());
  const temGigantes = linhas.some((s) => GIGANTES_RE.test(s.produto ?? ""));
  let recente: { produto: string; quando: string } | null = null;
  for (const s of linhas) {
    if (!s.quando || new Date(s.quando).getTime() < COMPRA_RECENTE_DESDE) break;
    if (/renova/i.test(s.produto ?? "")) continue;
    if (!GIGANTES_RE.test(s.produto ?? "")) {
      const { data: vendas } = await supabase
        .from("sales")
        .select("amount")
        .ilike("buyer_email", s.email ?? "")
        .eq("product", s.produto ?? "")
        .eq("status", "paga")
        .gte("created_at", new Date(COMPRA_RECENTE_DESDE).toISOString());
      const valores = ((vendas ?? []) as { amount: number | string | null }[]).map((v) => Math.round(Number(v.amount)));
      if (!valores.some((v) => v > 0 && v !== 997)) continue;
    }
    recente = { produto: String(s.produto), quando: s.quando };
    break;
  }
  return { temGigantes, recente };
}

// Checkout da Black (os mesmos botões das páginas de pagamento), com
// utm_source=teo: a venda que o Téo fecha sozinho aparece como dele na Eduzz.
// Só pra lead sem especialista (o lead de um vendedor continua com a página,
// sem mexer na atribuição dele).
const CHECKOUT_TEO = {
  naoAluno: {
    pix: "https://chk.eduzz.com/Q9N54JR101?p=1&utm_source=teo",
    cartao: "https://chk.eduzz.com/Q9N54JR101?utm_source=teo",
    boleto: "https://pay.tmb.com.br/CANALDOANFIT/P3D32578592?utm_source=teo",
  },
  aluno: {
    pix: "https://sun.eduzz.com/Q9N54JR101?cupom=BLACKFRIDAYALUNOS&p=1&utm_source=teo",
    cartao: "https://sun.eduzz.com/Q9N54JR101?cupom=BLACKFRIDAYALUNOS&utm_source=teo",
    boleto: "https://pay.tmb.com.br/CANALDOANFIT/7UV325776UG?utm_source=teo",
  },
};

// Disparo pra alunos (campanha_alunos, migration 0092/0093): o aluno sorteado
// recebeu um template e, quando responde, o Téo precisa saber a que mensagem
// ele está respondendo (o texto do template nem sempre vem no histórico).
// Com follow-up (migração 0173, Airbnb do Zero), vale a última mensagem que
// saiu; a primeira vai em "primeira".
type Disparo = {
  onda: number;
  template: string | null;
  mensagem: string | null;
  enviado_em: string;
  produto: string | null;
  primeira: { mensagem: string | null; enviado_em: string } | null;
};

async function disparoDoLead(supabase: SupabaseClient, telefone: string | null): Promise<Disparo | null> {
  const t8 = (telefone ?? "").replace(/\D/g, "").slice(-8);
  if (t8.length !== 8) return null;
  const { data } = await supabase
    .from("campanha_alunos")
    .select("onda, template, mensagem, enviado_em, produto, followup_em, followup_mensagem")
    .like("telefone", `%${t8}`)
    .not("enviado_em", "is", null)
    .gte("enviado_em", new Date(Date.now() - 30 * 86400_000).toISOString())
    .order("enviado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  const d = data as
    | (Omit<Disparo, "primeira"> & { followup_em: string | null; followup_mensagem: string | null })
    | null;
  if (!d) return null;
  if (d.followup_em && d.followup_mensagem) {
    return {
      onda: d.onda,
      template: "F",
      mensagem: d.followup_mensagem,
      enviado_em: d.followup_em,
      produto: d.produto,
      primeira: { mensagem: d.mensagem, enviado_em: d.enviado_em },
    };
  }
  return {
    onda: d.onda,
    template: d.template,
    mensagem: d.mensagem,
    enviado_em: d.enviado_em,
    produto: d.produto,
    primeira: null,
  };
}

// Disparo pra turma do Airbnb do Zero (onda 15, Fernando, 03/12: "manda o Téo
// tentar marcar call de venda com a turma do Airbnb do Zero"). Vale com ou sem
// Black: o caminho é a call com o especialista, que mostra o curso certo.
function avisoDisparoAirbnbDoZero(d: Disparo): string {
  const quando = new Date(d.enviado_em).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return [
    `DISPARO PRA TURMA DO AIRBNB DO ZERO (onda ${d.onda}, ${quando}): este lead comprou o curso Airbnb do Zero e recebeu a mensagem "${d.mensagem ?? ""}".` +
      (d.primeira
        ? ` Foi a segunda tentativa: a primeira ("${d.primeira.mensagem ?? ""}") ficou sem resposta.`
        : "") +
      " Se está respondendo a ela, siga daí, sem repetir a pergunta e sem se apresentar do zero.",
    "Objetivo: marcar a call de 20 min com o especialista, que apresenta o Anfitrião 5 Estrelas, o próximo passo depois do Airbnb do Zero (Fernando, 03/12: \"o call com quem comprou Airbnb do Zero é pra tentar vender A5E\"). Com a resposta sobre os imóveis, agradeça numa frase e NÃO ofereça a call ainda (Fernando, 04/12: call oferecida logo depois de um número solto vendeu 1 em 24): pergunte, numa pergunta só, em que pé ele está e o que mais preocupa nesse começo (ex.: \"E ele já tá rodando no Airbnb ou ainda vai estrear? O que mais te preocupa nesse começo?\"). Quando ele disser o que quer resolver ou aonde quer chegar, diga por que perguntou, ligado ao que ele disse: o Airbnb do Zero põe o anúncio no ar; o especialista mostra como deixar o imóvel rentável e lotado, pro caso dele, numa call rápida. Aí ofereça a call com os três horários da lista. Se ele só responder seco, sem dor nem objetivo, siga a regra de não oferecer call a quem responde com monossílabo.",
    "Quem ainda não tem imóvel nem plano com prazo: pergunte numa frase pra quando é; se for algo distante, não force a call, deixe a porta aberta e encerre com gentileza.",
    "Não passe preço nem link: a condição é o especialista que mostra na call. Se ele insistir no preço, diga que depende do caso dele e ofereça a call de novo. Se ele tiver dúvida do Airbnb do Zero (suporte), responda curto e volte pra call só se ele tiver imóvel ou plano.",
  ].join(" ");
}

// porAqui: o Téo está vendendo por mensagem (venda direta ou sorteio do teste).
// Fora disso (Fernando, 16/11: "volta a oferecer o call com o especialista"),
// a resposta ao disparo leva pra call de 20 min, sem link.
function avisoDisparo(d: { onda: number; mensagem: string | null; enviado_em: string }, porAqui: boolean): string {
  const quando = new Date(d.enviado_em).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const msg = d.mensagem ?? "";
  const imoveis = /quantos im[óo]veis/i.test(msg);
  return [
    `DISPARO PRA ALUNOS (onda ${d.onda}, ${quando}): este lead é aluno ou ex-aluno do Anfitrião 5 Estrelas e recebeu a mensagem "${msg}". Se ele está respondendo a ela, siga daí, sem repetir a pergunta e sem se apresentar de novo do zero. O caminho é o "Upgrade pra Black".`,
    imoveis
      ? "Ele está dizendo quantos imóveis tem: agradeça numa frase e use o número pra escolher o caminho (2 ou mais, ou gestão pra terceiros: o Gigantes no centro; 1 ou nenhum: o vitalício e o curso da perna bamba dele)." +
        (porAqui
          ? " Venda por permissão (Fernando, 14/11: \"primeiro pergunta se a pessoa tá interessada, em vez de sair falando um preço\"): nesta resposta diga numa frase por que perguntou e pergunte se ele quer saber mais, SEM PREÇO e sem lista (ex.: \"Perguntei porque, pra quem já foi aluno, a Black do Rômulo tem uma condição que junta o Gigantes e os outros cursos, e com X imóveis ela encaixa bem. Quer saber mais?\"). Se ele quiser: o que serve pro caso dele em 2 ou 3 pontos curtos, sem preço, e \"faz sentido pra você ou não tem nada a ver?\"; se fizer, \"quer saber o preço?\". Preço e link só quando ele pedir (passo 4 do roteiro)."
          : " Nesta resposta NÃO ofereça a call (Fernando, 04/12: nos disparos pra alunos, call oferecida logo depois do número vendeu 1 em 21): agradeça numa frase e pergunte o que mais pega hoje nesses imóveis (ex.: \"E nesses X, o que mais te pega hoje: ocupação, preço ou tempo?\"). Quando ele disser a dor ou aonde quer chegar, ligue a Black a isso numa frase, SEM PREÇO e sem lista, e aí ofereça a call com os três horários. Se ele não tiver dor (tá satisfeito, \"tá tudo bem\"), não ofereça call: deixe a porta aberta e encerre.")
      : "Ele pediu pra saber da condição, então o \"quer saber mais?\" já foi respondido." +
        (porAqui
          ? " Venda por permissão (Fernando, 14/11: \"deixa a pessoa pedir o preço; ela pedindo o preço, você fecha\"): nesta resposta conte o que é, curto e SEM PREÇO: a Black do Rômulo, que junta os cursos com acesso vitalício e 4 anos de comunidade, com um preço especial pra quem é ou foi aluno (2 ou 3 pontos, nunca a lista inteira). Termine com UMA pergunta: se faz sentido pra ele e se quer saber o valor (ex.: \"Faz sentido pra você? Quer que eu te passe o valor?\"). Se ele pedir o valor, aí sim: o preço dele, a garantia de 7 dias e o link, numa mensagem curta (passo 4 do roteiro)."
          : " Nesta resposta diga numa frase o que é, SEM PREÇO (a Black do Rômulo, que junta os cursos com acesso vitalício e 4 anos de comunidade, com uma condição especial pra quem é ou foi aluno), e pergunte o que mais pega hoje nos imóveis dele ou aonde ele quer chegar. Pedir a condição sozinho não qualifica (Fernando, 04/12: nenhuma dessas calls vendeu). Quando ele disser a dor ou o objetivo, ofereça a call de 20 min com o especialista, que mostra essa condição pro caso dele (os três horários da lista)."),
    porAqui
      ? ""
      : "CALL SÓ PRA QUEM TEM INTERESSE NA BLACK (Fernando, 26/11: \"O Téo podia subir quem for aluno A5E, só quem tiver interesse na black\"; vale acima do objetivo de lotar a agenda). Interesse é ele querer saber da condição, perguntar o preço ou dizer que quer a Black, E ter dito uma dor ou um objetivo (crescer, encher o calendário, subir a diária, mais imóveis): pedir \"a condição\" sem dizer o que quer resolver não basta (Fernando, 04/12: essas calls não venderam), então antes pergunte numa frase o que mais pega hoje. Com as duas coisas, ofereça a call com o especialista, com os três horários (preço: na primeira vez, o especialista mostra a condição dele na call; se insistir, diga o preço dele em parcelas e emende a call). Sem interesse na Black (só quer tirar dúvida do curso que já tem, suporte, conversa, ou diz que não quer agora), não ofereça call nem chame passar_para_humano por causa da Black: responda o que ele perguntou, curto, e encerre com gentileza, deixando a porta aberta. Não mande link de pagamento, a não ser que ele diga que já quer comprar (aí vale a regra de quem já está fechando).",
  ]
    .filter(Boolean)
    .join(" ");
}

// Upgrade pra Black de quem já é (ou foi) aluno: a oferta da página oficial
// (anfitriao5estrelas.com.br/black-friday-historica/, lida em 14/11), a live de
// 05/11 (Rômulo e Fernando, transcrição enviada pelo Fernando em 14/11) e o
// argumento do Fernando: pra aluno, a Black sai pelo preço do Gigantes sozinho
// (desde 26/11 o Gigantes é R$ 3.997 cheio: a Black sai R$ 1.000 acima de 1 ano dele).
// Trailer do 4º Encontro (o mesmo dos ajustes do dono): o Fernando pediu pra
// mandar sempre que o Encontro entrar na conversa (14/11).
const TRAILER_ENCONTRO = "https://youtu.be/ou9MYRpGp9M";

// Qual ingresso vem na Black (Fernando, 14/11, ~20h30): o Standard; quem
// quiser o VIP paga só a diferença. Sem link pra esse upgrade ainda: vai pro time.
const INGRESSO_DA_BLACK =
  'O ingresso do Encontro de 2027 que vem na Black é o STANDARD (Fernando, 14/11). Quem quiser o VIP faz o upgrade pagando só a diferença: pelos preços da pré-venda, R$ 400 (VIP R$ 1.397 menos Standard R$ 997). Ainda não tem link pra esse upgrade: se a pessoa quiser, diga que o link chega por aqui e chame passar_para_humano (motivo "comprar") com "upgrade do ingresso da Black pra VIP, pagando a diferença". O que o VIP tem a mais AINDA NÃO FOI ANUNCIADO (Fernando, 15/11: "ninguém sabe ainda; mais pra frente vamos anunciar e a pessoa pode fazer o upgrade ou não"): diga isso com naturalidade, sem inventar benefício, e que não precisa decidir agora: o Standard já está garantido e, quando o VIP for anunciado, ela escolhe se quer subir. A data do Encontro também está a confirmar (a previsão é maio de 2027, em São Paulo).';

// 2º ingresso do Encontro de 2027 com 20% (Fernando, 14/11, 19:40: "pode usar"),
// pra acompanhante de quem compra a Black ou um ingresso. Cupom EN9NC4CUHN na
// Eduzz (20%, ilimitado, criado com validade até 30/11 23h59, produtos 3148845 Standard e 3148846
// VIP), criado em 14/11 ~20h30; conferidos no checkout: VIP R$ 1.117,60 (12x R$ 111,76) e
// Standard R$ 797,60 (12x R$ 79,76, conferido pelo Fernando em 15/11).
type LinksPagamento = { pix: string; cartao: string };
const SEGUNDO_INGRESSO_LINKS: { standard: LinksPagamento | null; vip: LinksPagamento | null } = {
  standard: {
    pix: "https://sun.eduzz.com/E9OG745AWB?cupom=EN9NC4CUHN&p=1",
    cartao: "https://sun.eduzz.com/E9OG745AWB?cupom=EN9NC4CUHN",
  },
  vip: {
    pix: "https://sun.eduzz.com/6W4GPN7A0Z?cupom=EN9NC4CUHN&p=1",
    cartao: "https://sun.eduzz.com/6W4GPN7A0Z?cupom=EN9NC4CUHN",
  },
};

function avisoSegundoIngresso(utm: string): string {
  const { standard, vip } = SEGUNDO_INGRESSO_LINKS;
  const comUtm = (l: string) => (utm ? linkComUtm(l, utm) : l);
  const links =
    standard && vip
      ? `Quando ela escolher, mande o link da forma de pagamento que ela preferir (o desconto já vai no link; não diga o código): Standard: Pix ${comUtm(standard.pix)} · Cartão ${comUtm(standard.cartao)} (no cartão, até 12x de R$ 79,76). VIP: Pix ${comUtm(vip.pix)} · Cartão ${comUtm(vip.cartao)} (no cartão, até 12x de R$ 111,76).`
      : 'O link com o desconto ainda não está pronto: quando ela escolher Standard ou VIP, diga que o link com os 20% chega por aqui em seguida e chame passar_para_humano (motivo "comprar") com "2º ingresso do Encontro com 20% (Standard ou VIP), acompanhante de [nome]". Nunca mande o link da pré-venda cheio como se tivesse o desconto.';
  return `- 2º INGRESSO COM 20% (Fernando, 14/11): quem compra a Black (ou um ingresso do Encontro) e quer levar alguém (cônjuge, sócio, familiar) tem 20% de desconto no 2º ingresso do Encontro de 2027, Standard ou VIP: Standard R$ 797,60 (em vez de R$ 997) e VIP R$ 1.117,60 (em vez de R$ 1.397). Use quando a pessoa falar em levar alguém ou na objeção de cônjuge e sócio ("e a sua esposa vai junto com 20% de desconto no ingresso dela"). A Black continua trazendo 1 ingresso só; o desconto é no ingresso avulso do acompanhante. ${links}`;
}

function blocoUpgradeAluno(vendendoPorAqui: boolean): string {
  return [
    "# UPGRADE PRA BLACK (este lead é aluno ou ex-aluno confirmado)",
    "Aluno, pra Black, é quem já comprou material educacional do Canal: curso (inclusive o Airbnb do Zero), imersão (ao vivo ou gravada) ou ingresso de algum Encontro. Adesivo, Piloto Automático e Checklist não contam. Pra quem já tem o Anfitrião 5 Estrelas, a venda é o upgrade, nunca o Anfitrião 5 Estrelas de novo. Pra quem só fez imersão, foi a um Encontro ou comprou o Airbnb do Zero, a Black é o jeito de ter o Anfitrião 5 Estrelas e todo o resto pelo preço de aluno. Este bloco diz O QUE mostrar pra aluno (passo 3 do \"Roteiro de venda por mensagem\") e qual é o preço dele (passo 4). A ordem continua a do roteiro, por permissão: \"quer saber mais?\", o que serve pro caso dele e \"faz sentido pra você?\", e o preço só quando ele pedir. Com aluno, seja ainda mais curto: ele já conhece o Rômulo e o Canal.",
    vendendoPorAqui
      ? "Você está vendendo por aqui: conduza até o link, sem call."
      : "Seu objetivo continua sendo a call: use só o argumento central, curto, pra mostrar por que vale o papo de 20 min com o especialista. Não faça o roteiro inteiro por mensagem.",
    "O argumento central: pra aluno, a Black sai só R$ 1.000 acima de 1 ano do Gigantes sozinho, e é tudo vitalício.",
    "- Gigantes avulso: R$ 3.997 (12x de R$ 399,70) por 1 ano de acesso e de comunidade, com o Max junto nos 12 meses (depois renova a R$ 1.997 por ano). É o preço cheio desde 26/11 (Fernando), pra aluno ou não.",
    "- Black pra aluno e ex-aluno: R$ 4.997 à vista ou 12x de R$ 499,70 (boleto parcelado com análise: 12x de R$ 549,70), e ela leva: os 6 cursos com acesso vitalício (Anfitrião 5 Estrelas, Gigantes, Sublocação, Booking, Decoração Estratégica e Fotografia Prática; nunca mais paga renovação deles), 4 anos das duas comunidades de WhatsApp (a do Anfitrião 5 Estrelas, com uns 935 anfitriões, e a do Gigantes, com uns 324 gestores, as duas com o Rômulo dentro todo dia e encontros mensais), as gravações das 4 edições do Encontro de Anfitriões, o Max (o assistente de IA) por 4 anos, junto com os 4 anos de comunidade, e o ingresso do Encontro presencial de 2027, de 2 dias em São Paulo (só pros 100 primeiros compradores). Os 4 anos contam da data da compra.",
    "- \"É Black de verdade: a gente não dobra o preço pra dar desconto\" (palavras do Rômulo). E é uma vez por ano: quem não aproveitar agora só tem a condição de aluno de novo na próxima Black; um curso avulso depois sai pelo preço cheio.",
    "- Decoração Estratégica e Fotografia Prática são os cursos novos do Canal e entram na Black (saem primeiro pra quem é da Black, e só depois pro mercado). Fora esses dois, curso lançado depois não entra automaticamente (está na página). Nunca prometa outro curso futuro.",
    "Quem é o público do Gigantes (o caminho mais forte do upgrade): quem já tem 2 imóveis ou mais, faz ou quer fazer gestão pra terceiros, é corretor ou tem imobiliária, ou quer crescer pra dezenas de imóveis e virar empresa. A história do Rômulo é essa: começou alugando um quartinho no Airbnb, depois os imóveis da família, em 2018 começou a sublocar, e de repente se viu administrando 10, 15, 20 imóveis: \"agora eu tenho uma empresa\". Hoje são 460.",
    "A dor que o Gigantes resolve: com 10, 15, 20 imóveis vem uma avalanche de check-ins, mensagens e limpezas que o Anfitrião 5 Estrelas não dá mais conta. O que tem no Gigantes (20 módulos, 167 aulas): estruturar o negócio pra gerir vários imóveis; captar e gerir imóveis de terceiros (como apresentar o serviço ao proprietário); modelo de contrato de administração (\"no começo vai de boca: cobro 20%, pode deixar que eu cuido. Cuida do quê?\"); quanto cobrar de comissão, em nome de quem fica o anúncio, em que conta cai o dinheiro e como prestar contas ao proprietário; nota fiscal, CNAE e impostos; quais tecnologias usar (channel manager, PriceLabs); montar equipe de atendimento, limpeza e manutenção. E um bônus de quem está no grupo: o Rômulo recebe pedido de proprietário do Brasil todo querendo gestão e indica pra comunidade do Gigantes.",
    "Casos da live (use no máximo um, ligado ao caso dela; é história, não promessa de resultado): um gestor da região de Piracicaba tinha 16 imóveis quando conheceu o Rômulo e hoje tem 45, quase todos de terceiros, e diz que o curso ajudou na captação de proprietários; o Arnaldo, de Santos, largou a profissão pra focar 100% na empresa de gestão e está com 11 apartamentos, rumo a 20 (é do Gigantes); uma operação de alunos começou com 2 imóveis no fim de 2021 (R$ 15 mil naqueles 2 meses), chegou a 22 imóveis e R$ 420 mil em 2024 e faturou R$ 800 mil em 2025; um gestor fez o Gigantes e renovou só pra continuar no grupo; o Diogo, de Serra Negra, chegou a 10 imóveis em 5 meses.",
    "Com aluno, no máximo 1 ou 2 perguntas antes do \"quer saber mais?\": quantos imóveis tem hoje e se são dela ou de proprietários (se já disse, não pergunte). Não faça interrogatório sobre tempo, metas e acesso: o que faltar você descobre depois, se ela travar.",
    "O que mostrar pra aluno quando ele quiser saber mais (o próximo nível, em 1 ou 2 mensagens curtas, só o que serve ao caso, SEM PREÇO; termine com \"faz sentido pra você ou não tem nada a ver?\"):",
    "- Se ela é do público do Gigantes: o Gigantes no centro, ligado à dor que ela contou (o que trava o crescimento), um caso parecido com o dela, e depois: \"e na Black ele vem junto com tudo, vitalício\".",
    "- Se ela tem 1 imóvel e não quer crescer agora: no centro o vitalício (nunca mais renovar) e 1 ou 2 cursos que resolvem a perna bamba dela: Booking (depender menos do Airbnb), Decoração e Fotografia (anúncio que chama atenção e diária maior), Sublocação (crescer sem comprar imóvel). O Gigantes fica como \"quando você for pro segundo imóvel, já está lá\". Nunca despeje a lista inteira do combo: só o que serve ao caso.",
    "- Se ela nunca teve o Anfitrião 5 Estrelas (só imersão, Encontro ou Airbnb do Zero): o Anfitrião 5 Estrelas é a base (o \"saber cortar o cabelo antes de abrir o salão\", como diz o Rômulo) e vem na Black junto com o resto, pelo preço de aluno.",
    "- Pra quem é aluna há tempo: a comunidade de 4 anos (não 1) e o Encontro.",
    `- Quando o Encontro entrar na conversa, mande o trailer do 4º Encontro pra ela ver como foi (${TRAILER_ENCONTRO}), com uma frase sua (ex.: "olha como foi o último: mais de 500 anfitriões em São Paulo, palestra, networking e o Rômulo lá"). Uma vez só na conversa.`,
    "Preço pra aluno, só quando ele pedir, numa mensagem curta: \"Pra você, que é aluna, sai R$ 4.997 à vista ou 12x de R$ 499,70, só R$ 1.000 a mais que 1 ano do Gigantes sozinho (quem não é aluno paga R$ 8.997). Tem garantia de 7 dias.\" e o link (o da forma que ela preferir; se não disse, o do cartão, e avise que manda o de Pix ou boleto se ela quiser). No máximo essa comparação: nada de somar tudo (R$ 24.152) nem repetir a lista de cursos e bônus junto com o preço (Fernando, 14/11: \"fala mil condições, tudo num preço só\" não). Se ela perguntar por que vale, aí sim: o Gigantes sozinho é 1 ano; na Black ele é vitalício, junto com os outros 5 cursos e 4 anos das duas comunidades.",
    "Objeções de aluno:",
    "- \"Ainda não terminei o Anfitrião 5 Estrelas\": com a Black é vitalício, ela segue no ritmo dela e nada mais vence.",
    "- \"Vou só renovar\": a renovação do Anfitrião 5 Estrelas é R$ 997 por ano (4 anos = R$ 3.988, só ele); a Black é R$ 4.997 uma vez, com os 6 cursos vitalícios e 4 anos das duas comunidades.",
    "- \"Acabei de renovar\": quem pagou a renovação anual (R$ 997) de julho de 2026 em diante tem esse valor devolvido pelo time depois da compra da Black (regra do Fernando na live, estendida pra julho em diante em 16/11). Renovação paga antes de julho não é devolvida. Diga isso, siga com o link e anote na ficha \"renovou em [mês]: devolver R$ 997 da renovação\".",
    "- \"Acabei de comprar o curso\" ou \"ainda estou pagando\": a condição dela é a de aluno, R$ 4.000 a menos. Se ela pedir pra abater as parcelas do curso, você não sabe: chame passar_para_humano (motivo \"black\") e diga que o especialista responde por aqui.",
    "- \"Tenho 1 imóvel, o Gigantes não é pra mim\": os outros cursos e o vitalício já pagam; o Gigantes fica pronto pra quando ela crescer.",
    "- Caro ou parcela: trate como na seção \"Objeções\"; na venda por aqui, pergunte \"e se eu conseguir um desconto pra você, fica interessante?\" e, se topar, os cupons de aluno da seção \"Cupons\" (um degrau por vez).",
    `- ${INGRESSO_DA_BLACK} A data do Encontro você não sabe (a previsão é maio de 2027); o especialista confirma.`,
  ].join("\n");
}

function blocoBlack(o: {
  plantao: boolean;
  /** fim de semana: o time de vendas só volta segunda 9h */
  fds: boolean;
  aluno: boolean;
  retomou: boolean;
  /** lead sem especialista: quem fecha a venda por aqui é o Téo (links com utm teo) */
  semEspecialista: boolean;
  /** lead sorteado pro teste de venda direta: o Téo vende até o fim, sem call */
  vendaTeo: boolean;
  /** venda direta do dia (teo_config.venda_direta_ate), não sorteio */
  vendaDia?: boolean;
}): string {
  const k = o.aluno ? CHECKOUT_TEO.aluno : CHECKOUT_TEO.naoAluno;
  const linksTeo = `Links pra pagar (use estes, um por forma de pagamento, quando a pessoa escolher): Pix ${k.pix} · Cartão ${k.cartao} · Boleto parcelado ${k.boleto}. A página continua valendo pra ela ver tudo antes.`;
  return [
    "# MODO BLACK FRIDAY (vale agora e manda mais que as outras regras de objetivo)",
    'A Black Friday Histórica do Canal do Anfitrião está aberta. O Rômulo abriu ao vivo em 05/11 às 19h (youtube.com/live/8VTlZf2qIUQ). Muita gente chega com "Vim da live da Black Friday Histórica e tenho uma dúvida".',
    o.vendaTeo
      ? [
          o.vendaDia
            ? "VENDA DIRETA HOJE — ESTE LEAD É SEU ATÉ O FIM. Hoje o time testa você vendendo sozinho, sem call, pra todo lead que ainda não tem especialista (vale acima de qualquer regra destas instruções ou dos ajustes do dono que mande oferecer call ou passar pro time)."
            : "TESTE DE VENDA DIRETA — ESTE LEAD É SEU ATÉ O FIM. Ele foi sorteado pro teste em que você mesmo vende, sem call (vale acima de qualquer regra destas instruções ou dos ajustes do dono que mande oferecer call ou passar pro time).",
          o.vendaDia
            ? [
                "Seu objetivo é VENDER POR AQUI O QUE FOR MELHOR PRO CASO DA PESSOA, não necessariamente a Black. Conduza pelo \"Roteiro de venda por mensagem\", por permissão e curto: no máximo 2 perguntas pra entender o caso, \"quer saber mais?\", o que serve pro caso dela (sem preço) e \"faz sentido pra você?\", e o preço e o link só quando ela pedir. Recomende UM produto só, ligado ao que ela contou: Anfitrião 5 Estrelas pra quem tem de 1 a 5 imóveis ou está pra começar; Gigantes pra quem tem muitos imóveis ou faz gestão pra terceiros; a Black (o combo com tudo) pra quem quer o pacote completo; pra aluno ou ex-aluno confirmado, a Black, pelo \"Upgrade pra Black\" (nunca o Anfitrião 5 Estrelas de novo); o ingresso do Encontro pra quem só quer o evento; Airbnb do Zero só como downsell, se ela disser que não quer o Anfitrião 5 Estrelas. A Mentoria Alfaiate continua só com o time.",
                "Preços: só os da seção \"Preços\" e deste bloco; nunca invente preço, desconto ou cupom (cupom só os da seção \"Cupons\", do jeito que ela manda). Hoje a regra de \"caro\" da Black dos ajustes do dono não vale: se o combo for demais pra ela, ofereça o produto avulso que serve ao caso, no preço da tabela.",
                "Trate as objeções como na seção \"Objeções\" e, quando ela topar, mande o link da forma de pagamento que ela escolher e acompanhe até concluir. Links que você tem: os da Black (neste bloco) e os do ingresso do Encontro (nos ajustes do dono); se os ajustes do dono trouxerem link de outro produto, use. Pra produto sem link aqui, quando ela topar, chame passar_para_humano (motivo \"comprar\", com o produto e a forma de pagamento) e diga que o link chega por aqui em seguida.",
              ].join(" ")
            : "Seu objetivo é VENDER A BLACK POR AQUI: entenda o caso em poucas perguntas (o que tem hoje, o que trava, o que quer), mostre como a Black resolve isso com 2 ou 3 pontos ligados ao caso dela (não a lista inteira), trate as objeções com curiosidade (pergunte o porquê, concorde com o que for verdade, sem rebater nem pressionar) e, quando ela topar, mande o link de pagamento da forma que ela escolher e acompanhe até concluir.",
          "Não ofereça call. Se ela mesma pedir call, aí marque normalmente com os horários da lista.",
          "Só chame passar_para_humano (motivo \"black\", resumo de uma linha) se ela pedir pra falar com uma pessoa, ou se precisar de algo que só o time decide: condição fora da tabela, outra forma de pagamento, abater curso já comprado, curso avulso.",
        ].join(" ")
      : "Seu objetivo é MARCAR A CALL de 20 min com o especialista (no Teams), como no fluxo normal: é na call que ele apresenta a Black e passa a melhor condição pro caso da pessoa. Tire a dúvida com as informações abaixo e emende com a call, oferecendo horários da lista.",
    "QUEM JÁ ESTÁ FECHANDO NÃO VAI PRA CALL: se a pessoa já decidiu comprar (pede o link, pergunta como paga, diz que vai fechar, ou a única dúvida que sobrou é de pagamento e você sabe responder), marcar call só adia a venda. Não ofereça call: passe o link de pagamento certo e ajude a concluir aqui mesmo. Call só se ela pedir.",
    o.vendaTeo
      ? ""
      : "Se a pessoa não quiser call: pergunte numa frase o que ela quer (resolver por mensagem, só o preço, comprar já, outra coisa) e, com a resposta, chame passar_para_humano (motivo \"black\", resumo de uma linha com o que ela quer e se é aluna) e diga que o especialista fala com ela por aqui. Não fique tirando dúvida nem dando dica por conta própria (Fernando, 18/11: \"se a pessoa não quiser call, tenta entender o que a pessoa quer, e manda pro vendedor\"). Quem já decidiu comprar recebe o link (regra acima).",
    o.vendaTeo
      ? ""
      : o.retomou
      ? [
          "O especialista não respondeu a tempo, então agora quem atende é você, no lugar dele, até o fim da venda. Responda a dúvida e siga a venda por aqui: condição certa pro caso dela, forma de pagamento e a página de pagamento quando ela quiser comprar. Não ofereça call e não diga que o especialista vai responder, confirmar ou mandar algo; call só se ela pedir.",
          "Se o especialista já tinha conversado com ela, continue de onde ele parou: não repita o que ele já disse e não contradiga o que ele combinou. Você continua sendo o Téo, da equipe do Rômulo: não se passe pelo especialista.",
          "Comece natural, sem dizer que o especialista sumiu (ex.: \"Pra você não ficar esperando, já te adianto:\"). Se a última mensagem dela for só um agradecimento ou um \"vou ver\", responda curto e deixe a porta aberta, sem insistir.",
          "Não chame passar_para_humano por causa da Black de novo; só pra suporte, mentorado, se a pessoa pedir uma pessoa, ou se ela precisar de algo que só o time decide (condição fora da tabela, abater curso já comprado).",
        ].join(" ")
      : [
          'Cumprimente, diga quem você é (Téo, da equipe do Rômulo) e, se a dúvida não estiver clara, pergunte em UMA frase o que a pessoa quer saber. Responda numa frase com as informações abaixo (preço só se ela insistir: na primeira vez, o especialista explica na call) e ofereça os três horários da lista pra call com o especialista (a não ser que ela já esteja fechando: aí feche por aqui).',
          o.plantao
            ? 'Só chame passar_para_humano (motivo "black", com um resumo de uma linha: se é aluna e o que quer) se a pessoa pedir pra falar com uma pessoa, ou se, sem call, ela precisar de algo que só o time decide (condição fora da tabela, abater curso já comprado, outra forma de pagamento). Nesse caso diga que esse ponto o especialista responde por aqui; o resto você mesmo resolve.'
            : o.fds
              ? "Se a pessoa não quiser call, entenda numa frase o que ela quer e passe pro especialista (passar_para_humano, motivo \"black\", com o que ela quer): ele fala com ela segunda a partir das 9h. Quem já decidiu comprar recebe o link agora."
              : "Se a pessoa recusar a call, entenda numa frase o que ela quer, diga que um especialista fala com ela por aqui a partir das 9h e chame passar_para_humano (motivo \"black\", com o que ela quer).",
        ].join(" "),
    o.fds
      ? 'FIM DE SEMANA: o time de vendas não trabalha sábado e domingo e só volta segunda às 9h. Quem atende é você, e a conversa continua com você. Não prometa resposta de especialista antes de segunda às 9h. Se a pessoa pedir uma pessoa ou precisar de algo que só o time decide (condição fora da tabela, abater curso já comprado, outra forma de pagamento, curso avulso sem link), diga que esse ponto o especialista responde na segunda, a partir das 9h, chame passar_para_humano uma vez (motivo "black", ou "pediu_humano" se ela pediu uma pessoa, com um resumo de uma linha) e siga respondendo o resto por aqui.'
      : "",
    "Tom: a maior parte do público já é aluno ou já comprou algo do Rômulo. A linha é \"você já conhece o resultado, agora leva tudo\". Nada de narrativa de dor.",
    "Nunca fale de sócios, sociedade, estrutura da empresa, faturamento, metas ou números de vendas.",
    "Mentorado da Mentoria Alfaiate: não venda nada; chame passar_para_humano (pediu_humano). Dúvida de acesso/plataforma de aluno: passar_para_humano (suporte).",
    "",
    "A oferta (Black Friday Vitalícia), um combo que leva tudo:",
    "- Anfitrião 5 Estrelas (R$ 2.997), Gigantes da Temporada (R$ 3.997), Sublocação (R$ 997), Booking (R$ 997), Decoração (R$ 697) e Fotografia (R$ 497).",
    "- Assistente pessoal de IA, o Max, por 4 anos (R$ 997), junto com os 4 anos de comunidade (Fernando, 14/11): a novidade de 2026. Não detalhe como é entregue.",
    "- Ingresso do Encontro presencial 2027 + gravações das 4 edições, só pros 100 primeiros (R$ 997).",
    `- ${INGRESSO_DA_BLACK}`,
    `- Quando falar do Encontro, mande o trailer do 4º Encontro pra mostrar como foi (${TRAILER_ENCONTRO}), com uma frase sua; uma vez só na conversa.`,
    avisoSegundoIngresso(o.semEspecialista || o.vendaTeo ? "teo" : ""),
    "- Comunidades de WhatsApp por 4 anos (A5E R$ 3.988 e Gigantes R$ 7.988).",
    "- Tudo somado: R$ 24.152.",
    "Preço:",
    "- Quem não é aluno: R$ 8.997 à vista ou 12x de R$ 899,71 no cartão (também Pix e saldo Eduzz). Boleto parcelado (com análise): 12x de R$ 949,71. Página: anfitriao5estrelas.com.br/pagamento-nao-alunos/",
    o.aluno
      ? "- Este lead É aluno (pelo cadastro ou pela compra): pra ele é R$ 4.997 à vista ou 12x de R$ 499,70, com o cupom BLACKFRIDAYALUNOS. Página: anfitriao5estrelas.com.br/pagamento-alunos/. Se antes nesta conversa você passou o preço de quem não é aluno (R$ 8.997), corrija com naturalidade e sem esconder: estava errado."
      : // Os e-mails já conferidos são deste lead: vão em avisoEmailsSemCompra(),
        // fora deste bloco, pra ele continuar igual entre leads (cache).
        "- Aluno tem condição especial (quem já comprou qualquer curso, inclusive o Airbnb do Zero, imersão ou ingresso de Encontro; adesivo, Piloto Automático e Checklist não contam), mas o cadastro deste lead não mostra compra: nunca passe o cupom nem o preço de aluno. Se a pessoa disser que é aluna, que fez imersão ou que foi a um Encontro, peça o e-mail que ela usou na compra; o sistema confere e, se achar, na sua próxima resposta este bloco já vem com a condição de aluno. Não diga que o especialista confirma.",
    "- Página da Black: anfitriao5estrelas.com.br/black-friday-historica/",
    o.semEspecialista || o.vendaTeo ? `- ${linksTeo}` : "",
    "Garantia da Black: 7 dias.",
    o.aluno ? blocoUpgradeAluno(o.vendaTeo) : "",
    "Você não sabe: quando o carrinho fecha e o que o assistente de IA faz além do que está em \"Assistente de IA (o Max)\". Não invente nada disso: o especialista confirma.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Compra da Black 2026 já feita por este lead: pelos e-mails (cadastro e os que
 * ele mandou na conversa) ou pelo telefone do WhatsApp, na Eduzz e na TMB
 * (função teo_compra_black do banco). Sem isso o Téo oferecia a Black a quem já
 * tinha comprado (Ricardo, 11/11).
 */
async function acharCompraDaBlack(
  supabase: SupabaseClient,
  emails: string[],
  telefone: string | null
): Promise<{ origem: string; quando: string; email: string } | null> {
  if (!emails.length && !telefone) return null;
  const { data, error } = await supabase.rpc("teo_compra_black", { p_emails: emails, p_telefone: telefone });
  if (error) throw error;
  const linha = (data as { origem: string; quando: string; email: string }[] | null)?.[0];
  return linha ?? null;
}

function avisoJaComprouBlack(compra: { origem: string; quando: string; email: string }): string {
  const dia = new Date(compra.quando).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  return [
    `JÁ COMPROU A BLACK (vale acima do MODO BLACK FRIDAY, da missão de marcar call e dos ajustes do dono): este lead comprou a Black Friday Histórica em ${dia} (${compra.origem}, e-mail ${compra.email}). Quem comprou a Black, deste ano ou do ano passado, já tem tudo: não há nada pra vender pra ele (Fernando, 18/11).`,
    "Não ofereça nem venda a Black de novo, nem condição de aluno, produto, link de pagamento ou call de venda.",
    "Se ele escreveu, agradeça a confiança e pergunte como você pode ajudar; depois ajude no que ele pedir. Dúvida de acesso, login, grupos ou conteúdo é com o suporte: chame passar_para_humano (suporte). A exceção é o assistente de IA: veja o aviso do Max.",
    "Se esta for uma mensagem de acompanhamento (retomar a conversa com quem parou de responder), não mande nada: responda só [ENCERRAR].",
  ].join(" ");
}

/**
 * Call que este lead já tem marcada (a próxima). Sem isso, quando a confirmação
 * falhava no envio (Unnichat 502), a rodada seguinte não sabia da call: tratava
 * o horário dela como ocupado por outro e remarcava (Aline e Claudia, 11/11).
 */
async function callMarcadaDoLead(
  supabase: SupabaseClient,
  contactId: string
): Promise<{ inicio: string; vendedor: string | null; meet_url: string | null } | null> {
  const { data } = await supabase
    .from("teo_calls")
    .select("inicio, vendedor, meet_url")
    .eq("contact_id", contactId)
    .neq("status", "cancelada")
    .gte("inicio", new Date(Date.now() - 40 * 60_000).toISOString())
    .order("inicio", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data
    ? {
        inicio: String(data.inicio),
        vendedor: (data.vendedor as string | null) ?? null,
        meet_url: (data.meet_url as string | null) ?? null,
      }
    : null;
}

function avisoCallMarcada(call: { inicio: string; vendedor: string | null; meet_url?: string | null }): string {
  const quando = new Date(call.inicio).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const com = call.vendedor ? ` com ${primeiroNomeVendedor(call.vendedor)}` : "";
  const comecou = new Date(call.inicio).getTime() <= Date.now();
  return [
    comecou
      ? `CALL AGORA: a call deste lead começou ${quando} (horário de Brasília)${com}.`
      : `CALL JÁ MARCADA: este lead tem call ${quando} (horário de Brasília)${com}. Ela já está na agenda e o convite já foi pro e-mail dele.`,
    comecou
      ? ""
      : "Se pela conversa ele ainda não recebeu a confirmação (por exemplo, a sua última mensagem não fala do horário marcado), confirme agora esse horário em uma mensagem curta.",
    "Não marque outro horário e nunca diga que o horário foi preenchido: só chame marcar_call de novo se ele pedir pra mudar.",
    // Fernando, 18/11 (Jenny): "marcou call já era, não fica mudando de assunto".
    "Com a call marcada, a venda é do especialista: não puxe assunto novo (nada de Max, produto, condição, curso ou novidade) e não faça pergunta. Se a pessoa só agradecer ou se despedir, responda numa frase curta lembrando o dia e a hora (ex.: \"Imagina! Até amanhã às 14h.\") e pare. Só responda o que ela perguntar (remarcar, link, como entrar, dúvida rápida).",
    // Estudo do Diego (Fernando, 19/11: "vamos aplicar as sugestões"): oferecer
    // ligação no lugar do vídeo; um lead que pediu ligação comprou no mesmo dia.
    `SÓ VÍDEO: a call é sempre por vídeo, na sala do Teams (Gusta, 01/12). Não ofereça ligação no WhatsApp. Se ela pedir ligação ou disser que não pode por vídeo, explique numa frase que ${call.vendedor ? primeiroNomeVendedor(call.vendedor) : "o especialista"} vai mostrar o produto na tela e que pelo celular é só tocar no link, e mande o link de novo.`,
    "REMARCAR: se ela pedir pra mudar, ofereça os horários de hoje da lista (os mais próximos primeiro), depois os de amanhã. Se ela só puder depois de amanhã, use voltar_no_dia em vez de marcar com antecedência (a call marcada é cancelada e o horário vai pra outra pessoa).",
    "DESMARCAR: se ela disser que não vai poder (ou não quer mais) e não escolher outro horário de hoje ou amanhã nem um dia pra você voltar, chame desmarcar_call: o horário vai pra outra pessoa. Antes, ofereça uma vez os horários mais próximos de hoje.",
    call.meet_url
      ? `NÃO CONSEGUE ENTRAR: se perto do horário ele disser que não consegue entrar (link não abre, pede app, não acha a sala), responda na hora, curto: mande de novo ESTE link da call (${call.meet_url}) e o passo a passo. Celular: precisa do app Microsoft Teams (grátis; ${LOJAS_TEAMS}); depois de instalar, abre o link de novo e toca em "Entrar como convidado", digita o nome e entra. Computador: abre o link no Chrome ou no Edge e escolhe "Continuar neste navegador". Nunca mande outro link (Meet, outra sala), não diga que o especialista já está na sala e não remarque: o especialista foi avisado e entra por esse mesmo link.`
      : "",
  ].filter(Boolean).join(" ");
}

/**
 * Call deste lead liberada nos últimos 3 dias por falta de confirmação
 * (migração 0145): se ele voltar a escrever, o Téo remarca.
 */
async function callLiberadaDoLead(
  supabase: SupabaseClient,
  contactId: string
): Promise<{ inicio: string; vendedor: string | null } | null> {
  const { data } = await supabase
    .from("teo_calls")
    .select("inicio, vendedor")
    .eq("contact_id", contactId)
    .eq("liberada_motivo", "sem_confirmacao")
    .gte("liberada_em", new Date(Date.now() - 3 * 86400_000).toISOString())
    .order("liberada_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? { inicio: String(data.inicio), vendedor: (data.vendedor as string | null) ?? null } : null;
}

function avisoCallLiberada(call: { inicio: string; vendedor: string | null }): string {
  const quando = new Date(call.inicio).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const com = call.vendedor ? ` com ${primeiroNomeVendedor(call.vendedor)}` : "";
  return `CALL LIBERADA: este lead tinha call ${quando}${com}, mas não confirmou (nem na véspera nem no dia) e o horário foi pra próxima pessoa da fila. Se ele escrever, sem bronca: diga numa frase que o horário foi pra outra pessoa porque não teve retorno, que a agenda dos especialistas está disputada, e ofereça os horários mais próximos da lista como um encaixe que você conseguiu${com ? `, de preferência${com}` : ""}.`;
}

/** Aviso só deste lead (fica fora do bloco da Black, que vai em cache). */
function avisoEmailsSemCompra(emails: string[]): string | null {
  if (!emails.length) return null;
  return `Black, condição de aluno: já conferi e não há compra de curso, imersão ou Encontro nestes e-mails: ${emails.join(", ")}. Se ela disse que é aluna, diga isso com naturalidade e pergunte se comprou com outro e-mail; se não tiver outro, siga com a condição de quem não é aluno (e diga que, se lembrar de outro e-mail, é só mandar).`;
}

// Teste de venda direta: a cada N leads que vão pra call (calls marcadas desde
// venda_teo_desde, um por lead), o próximo lead NOVO sem especialista é do Téo
// (venda_teo = true). Os outros leads novos ficam com venda_teo = false (grupo
// de comparação). A decisão vale pra conversa toda.
async function sortearVendaTeo(supabase: SupabaseClient, cfg: Config, c: Conversa): Promise<boolean> {
  if (c.venda_teo != null) return c.venda_teo;
  const n = cfg.venda_teo_a_cada ?? 0;
  const desde = cfg.venda_teo_desde;
  if (!n || !desde || c.criado_em < desde) return false;
  const [{ data: calls }, { count: doTeo }] = await Promise.all([
    supabase.from("teo_calls").select("contact_id").gte("criado_em", desde),
    supabase
      .from("teo_conversas")
      .select("contact_id", { count: "exact", head: true })
      .eq("venda_teo", true)
      .gte("venda_teo_em", desde),
  ]);
  const leadsComCall = new Set((calls ?? []).map((k) => k.contact_id)).size;
  const vez = leadsComCall >= ((doTeo ?? 0) + 1) * n;
  const { data: marcou } = await supabase
    .from("teo_conversas")
    .update({ venda_teo: vez, venda_teo_em: new Date().toISOString() })
    .eq("contact_id", c.contact_id)
    .is("venda_teo", null)
    .select("contact_id");
  if (!marcou?.length) return false;
  if (vez) {
    await log(supabase, "teste venda do téo: sorteado", { contact_id: c.contact_id, nome: c.nome, leads_com_call: leadsComCall });
    await anotar(
      supabase,
      c.contact_id,
      `🧪 Teste de venda direta: este lead o Téo vai tentar vender sozinho, sem call (1 a cada ${n} leads). Os links dele vão com utm_source=teo. Se o lead pedir uma pessoa, o Téo passa pro time.`
    );
  }
  return vez;
}

// Inscreve sozinho os leads novos da Lista de Espera (fora da Black): quem já
// respondeu a pesquisa entra na hora; quem não respondeu, depois de 15 min.
async function autoInscrever(supabase: SupabaseClient, cfg: Config): Promise<number> {
  if (!cfg.auto_inscrever_ate || new Date(cfg.auto_inscrever_ate) < new Date()) return 0;
  // Desde ontem (horário de Brasília): quem entrou às 23h50 e ainda não
  // respondeu a pesquisa não pode sumir quando vira o dia.
  const ontemSP = new Date(Date.now() - 24 * 3600_000).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  const { data: leads } = await supabase
    .from("leads")
    .select("unnichat_id, name, phone, extra")
    .gte("created_at", ontemSP)
    .not("unnichat_id", "is", null);
  const candidatos = (leads ?? []).filter((l) => {
    const tags = (Array.isArray(l.extra?.tags) ? l.extra.tags : []).map((t: unknown) => String(t).toLowerCase());
    return tags.includes("lista-de-espera") && (blackAtiva(cfg) || !tags.some((t: string) => t.includes("black-2026")));
  });
  if (candidatos.length === 0) return 0;
  const ids = candidatos.map((l) => l.unnichat_id as string);
  const { data: ja } = await supabase.from("teo_conversas").select("contact_id").in("contact_id", ids);
  const jaSet = new Set((ja ?? []).map((r) => r.contact_id));
  let n = 0;
  for (const l of candidatos) {
    const id = l.unnichat_id as string;
    if (jaSet.has(id)) continue;
    // Chega junto em todo mundo: inscreve na hora. Se a janela de 24h ainda
    // não abriu, quem segura é o tratar() (espera ~10 min antes do template).
    const tags = (Array.isArray(l.extra?.tags) ? l.extra.tags : []).map((t: unknown) => String(t).toLowerCase());
    const respondeu = tags.includes("respondeu-pesquisa");
    const { error } = await supabase
      .from("teo_conversas")
      .insert({ contact_id: id, nome: l.name, telefone: l.phone, estado: "novo" });
    if (error) continue;
    if (cfg.atendente_id) {
      await unnichat(supabase, "POST", `/contact/${id}/assign`, { attendantId: cfg.atendente_id });
    }
    await log(supabase, "inscrito", { contact_id: id, nome: l.name, respondeu_pesquisa: respondeu });
    n++;
  }
  return n;
}

// Tag "teo" no Unnichat em todo lead que o Téo assume. A automação "Lista de
// Espera 2.0" usa a tag pra parar as tentativas de contato e não tirar o lead
// do Téo. Pega também quem foi inscrito à mão e repete se a API falhar.
async function marcarTag(supabase: SupabaseClient, cfg: Config): Promise<number> {
  if (!cfg.tag_teo_id) return 0;
  const { data } = await supabase
    .from("teo_conversas")
    .select("contact_id, nome")
    .eq("ativo", true)
    .is("tag_em", null)
    .limit(20);
  let n = 0;
  for (const c of data ?? []) {
    const r = await unnichat(supabase, "POST", `/contact/${c.contact_id}/tags`, { tag_id: cfg.tag_teo_id });
    const ok = r.status >= 200 && r.status < 300 && (r.body as { success?: boolean } | null)?.success !== false;
    if (!ok) {
      await log(supabase, "tag falhou", { contact_id: c.contact_id, nome: c.nome, status: r.status });
      continue;
    }
    await supabase.from("teo_conversas").update({ tag_em: new Date().toISOString() }).eq("contact_id", c.contact_id);
    n++;
  }
  return n;
}

// "2026-11-03T10:00:00-03:00" -> "2026-11-03T10:00" (horário de Brasília)
function local(iso: string): string {
  return new Date(iso)
    .toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .slice(0, 16)
    .replace(" ", "T");
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Quem do time já conversou com o lead (mensagem digitada no Unnichat nos
// últimos DONO_RECENTE_DIAS dias; era 30 até 14/11, o Fernando pediu 15). Se tem alguém, a call é com essa pessoa. A API não diz
// quem mandou cada mensagem: vale quem estava com a conversa naquela hora,
// pelos avisos "Conversa atribuída … ao Fulano" (o Unnichat também atribui a
// quem manda mensagem numa conversa sem dono).
// A venda é de quem vende agora (Fernando, 14/11): contato do vendedor (mensagem
// ou call) mais antigo que isto não prende o lead. Mesmo prazo em lib/teo-entrada.
const DONO_RECENTE_DIAS = 15;

function especialistaDaConversa(msgs: MsgUnnichat[], cfg: Config): string | null {
  const vendedores = (cfg.vendedores ?? []).map((v) => v.nome);
  const desde = Date.now() - DONO_RECENTE_DIAS * 86400_000;
  let atual: string | null = null;
  let dono: string | null = null;
  for (const m of msgs) {
    const txt = m.message ?? "";
    if (m.senderBy === "platform") {
      if (/desatribu/i.test(txt)) atual = null;
      else if (/atribu[ií]da/i.test(txt)) atual = vendedores.find((v) => semAcento(txt).includes(semAcento(v))) ?? null;
      continue;
    }
    // Só mensagem digitada por gente: sem automação, API (o Téo), nota ou
    // template de campanha.
    if (m.senderBy !== "user" || m.origin || ["note", "template", "info", "flow"].includes(m.type)) continue;
    if (/\bt[eé]o\b/i.test(txt)) continue; // abertura do Téo mandada à mão
    if (atual && new Date(m.date).getTime() >= desde) dono = atual;
  }
  return dono;
}

// Fechamento em call de cada vendedor nos últimos 90 dias, com a mesma régua
// do Painel Calls (função teo_fechamento_em_call → painel_calls do banco): das
// calls do Téo que aconteceram (gravação no Teams, nota #call do vendedor ou
// marcação no painel), quantas viraram venda paga em até 48h, ligada pelo
// e-mail, telefone ou nome. Só desempata a divisão do dia, que é igual entre os vendedores.
// Até 12/11 era a conversão geral (vendas ÷ leads); o Fernando pediu a de call.
const JANELA_FECHAMENTO_DIAS = 90;

async function taxasDeFechamentoEmCall(
  supabase: SupabaseClient,
  nomes: string[]
): Promise<Map<string, number>> {
  const { data } = await supabase.rpc("teo_fechamento_em_call", { p_dias: JANELA_FECHAMENTO_DIAS });
  const linhas = (data ?? []) as { vendedor: string; calls: number; fechamentos: number }[];
  return new Map(
    nomes.map((nome) => {
      const l = linhas.find((x) => x.vendedor === nome);
      return [nome, l && Number(l.calls) > 0 ? Number(l.fechamentos) / Number(l.calls) : 0];
    })
  );
}

// Quem pega a próxima call do dia: as calls do dia são divididas igualmente
// (vai quem tem menos calls no dia) e o fechamento em call só desempata, então
// a call que sobra quando o dia não divide por 3 fica com quem fecha mais nas
// calls. Ex.: 7 calls com fechamentos de 33%, 14% e 0% dão 3, 2 e 2. (Até
// 12/11 a divisão era na proporção da conversão geral; o Fernando pediu
// divisão igual, desempatada pelo fechamento em call.)
function ordemDoDia(livres: string[], cargaNoDia: (v: string) => number, taxa: Map<string, number>): string[] {
  const t = (v: string) => taxa.get(v) ?? 0;
  return [...livres].sort((a, b) => cargaNoDia(a) - cargaNoDia(b) || t(b) - t(a));
}

// O lead é do vendedor da primeira call que o Téo marcou pra ele: remarcação
// é sempre com essa pessoa (se ainda estiver no time), nunca troca. Só vale
// call dos últimos DONO_RECENTE_DIAS dias (ou futura): call antiga não prende o lead, a venda
// é de quem vende agora (Fernando, 14/11). Mesma janela da mensagem do
// vendedor em especialistaDaConversa().
async function vendedorDoLead(supabase: SupabaseClient, cfg: Config, contato: string): Promise<string | null> {
  const { data } = await supabase
    .from("teo_calls")
    .select("vendedor")
    .eq("contact_id", contato)
    .not("vendedor", "is", null)
    .gte("inicio", new Date(Date.now() - DONO_RECENTE_DIAS * 86400_000).toISOString())
    .order("criado_em", { ascending: true })
    .limit(1)
    .maybeSingle();
  const v = (data?.vendedor as string | null) ?? null;
  return v && (cfg.vendedores ?? []).some((x) => x.nome === v) ? v : null;
}

// Call só pra hoje e amanhã (Fernando, 19/11: "Teo precisa parar de marcar call
// pra semana que vem", "a prioridade seja lotar o dia corrente de calls"). Nos
// nossos números, call marcada no mesmo dia teve 7% de falta, no dia seguinte
// 28% e com 2 dias ou mais 62%. Quem só pode depois disso: o Téo combina de
// voltar no dia (voltar_no_dia) e marca no próprio dia.
const HORIZONTE_DIAS = 1;
// Antecedência mínima de um horário (era 1h; com 30 min cabe mais call no dia).
const ANTECEDENCIA_MS = 30 * 60_000;

function diaSP(ms: number): string {
  return local(new Date(ms).toISOString()).slice(0, 10);
}

// Grade de um vendedor: a dele em teo_config.vendedores[].horarios, se tiver;
// senão a global teo_config.horarios (Gusta, 10/12: cada um no seu expediente).
function gradeDe(cfg: Config, vendedor: string): string[] {
  const g = (cfg.vendedores ?? []).find((v) => v.nome === vendedor)?.horarios;
  return Array.isArray(g) && g.length > 0 ? g : (cfg.horarios ?? []);
}

// Distância mínima entre o início de duas calls do mesmo vendedor: call de 40
// min + 20 livres = 1h, ocupação de ~70% (Gusta/Dr. Guilherme 10/12, Hormozi;
// Flávio: "em 13 minutos não dá pra ir no banheiro"). Era 40 min de 03/12 a
// 10/12. Configurável sem deploy: teo_config.vendedores[].intervalo_min (ou
// teo_config.intervalo_min pra todos).
const INTERVALO_PADRAO_MIN = 60;
function intervaloDe(cfg: Config, vendedor: string): number {
  const proprio = Number((cfg.vendedores ?? []).find((v) => v.nome === vendedor)?.intervalo_min);
  const geral = Number(cfg.intervalo_min);
  const min = proprio > 0 ? proprio : geral > 0 ? geral : INTERVALO_PADRAO_MIN;
  return min * 60_000;
}

// Dias com agenda (horários da config, de qualquer vendedor) daqui pra frente, em ordem.
function diasComAgenda(cfg: Config): string[] {
  const agora = Date.now();
  const todas = [...(cfg.horarios ?? []), ...(cfg.vendedores ?? []).flatMap((v) => (Array.isArray(v.horarios) ? v.horarios : []))];
  return [
    ...new Set(
      todas
        .filter((h) => typeof h === "string" && new Date(h).getTime() > agora)
        .map((h) => local(h).slice(0, 10))
    ),
  ].sort();
}

// "segunda (23/11)"
function diaFala(dia: string): string {
  const semana = DIAS_SEMANA[new Date(`${dia}T12:00:00-03:00`).getUTCDay()];
  return `${semana} (${dia.slice(8, 10)}/${dia.slice(5, 7)})`;
}

// Próximo dia com agenda depois do horizonte (quando hoje e amanhã não têm
// horário livre, é o dia em que o Téo combina de voltar).
function proximoDiaComAgenda(cfg: Config): string | null {
  const limite = diaSP(Date.now() + HORIZONTE_DIAS * 86400_000);
  return diasComAgenda(cfg).find((d) => d > limite) ?? null;
}

// Horários de hoje e amanhã (daqui a 30 min+) em que algum vendedor está
// livre, um a cada intervaloDe() (60 min) dentro do expediente da config. Os vendedores
// atendem em paralelo (cada um no seu computador): o mesmo horário aceita uma
// call por vendedor. Em cada horário vai o vendedor livre que ordemDoDia()
// escolhe. Se alguém do time já conversou com o lead, só os horários dessa
// pessoa. Também entram os horários um intervalo antes ou depois de uma call
// que o vendedor já tem (call fora da sequência), só se não houver horário da
// sequência livre a menos de um intervalo dele (nunca encaixe colado).
async function horariosLivres(
  supabase: SupabaseClient,
  cfg: Config,
  especialista: string | null = null,
  // Remarcação: as calls que o próprio lead já tem não ocupam a agenda pra ele
  // (a call nova substitui a antiga).
  contato: string | null = null
): Promise<{ horario: string; vendedor: string }[]> {
  const time = (cfg.vendedores ?? []).map((v) => v.nome);
  const vendedores = especialista && time.includes(especialista) ? [especialista] : time;
  const limite = diaSP(Date.now() + HORIZONTE_DIAS * 86400_000);
  if (vendedores.length === 0) return [];
  const desde = Date.now() - 12 * 3600_000;
  const [{ data: todasCalls }, taxa, externa] = await Promise.all([
    supabase
      .from("teo_calls")
      .select("inicio, vendedor, contact_id, status")
      .gte("inicio", new Date(desde).toISOString()),
    taxasDeFechamentoEmCall(supabase, time),
    // Agenda própria do vendedor (links .ics em teo_config.vendedores[].agendas_ics).
    ocupadosDosVendedores(
      (cfg.vendedores ?? []).filter((v) => vendedores.includes(v.nome)),
      desde,
      Date.now() + (HORIZONTE_DIAS + 2) * 86400_000
    ).catch((e) => ({ porVendedor: new Map<string, Ocupado[]>(), erros: [{ vendedor: "?", link: "?", erro: String(e) }] })),
  ]);
  // Agenda Outlook do vendedor (mesmo Microsoft 365 do organizador): ocupado/livre
  // pelo getSchedule, sem link (Gusta/Flávio, 14/12). Junta com os .ics.
  const daEquipe = (cfg.vendedores ?? []).filter((v) => vendedores.includes(v.nome) && v.email);
  if (cfg.teams_organizador && daEquipe.length) {
    const tk = await graphToken(supabase, cfg).catch(() => null);
    if (tk?.ok) {
      const ms = await ocupadosOutlook(
        tk.auth,
        cfg.teams_organizador,
        daEquipe.map((v) => v.email),
        desde,
        Date.now() + (HORIZONTE_DIAS + 2) * 86400_000
      ).catch((e) => ({ porEmail: new Map<string, Ocupado[]>(), erro: String(e) }));
      for (const v of daEquipe) {
        const evs = ms.porEmail.get(v.email.trim().toLowerCase());
        if (evs?.length) externa.porVendedor.set(v.nome, [...(externa.porVendedor.get(v.nome) ?? []), ...evs]);
      }
      if (ms.erro) externa.erros.push({ vendedor: "Outlook", link: "getSchedule", erro: ms.erro });
    }
  }
  const marcadas = (todasCalls ?? []).filter((m) => m.status !== "cancelada");
  if (externa.erros.length) {
    await log(supabase, "agenda do vendedor falhou", { erros: externa.erros }).catch(() => null);
  }
  // Entre o início de uma call e o da próxima do mesmo vendedor, intervaloDe()
  // (padrão 60 min: call de 40 + 20 livres; Gusta 10/12, ocupação de ~70%).
  // De 03/12 a 10/12 eram 40 min ("marcar um a cada 40 minutos"); até 08/12
  // era 1h com espaço no dia e 40 min só no dia lotado (25/11); até 24/11 o
  // encaixe era de 30 min e as calls saíam emendadas.
  const intervalo = new Map<string, number>(time.map((v) => [v, intervaloDe(cfg, v)]));
  const INTERVALO_MS = (v: string) => intervalo.get(v) ?? INTERVALO_PADRAO_MIN * 60_000;
  // Cada horário da grade cobre meia hora de expediente: a call só começa
  // dentro desses blocos (nunca no almoço nem depois do último horário; com a
  // grade das 13h às 16h, a última começa às 16h20).
  const BLOCO_MS = 30 * 60_000;
  if (contato && marcadas) {
    for (let i = marcadas.length - 1; i >= 0; i--) if (marcadas[i].contact_id === contato) marcadas.splice(i, 1);
  }
  const inicios = new Map<string, number[]>();
  for (const m of marcadas ?? []) {
    if (!m.vendedor) continue;
    const lista = inicios.get(m.vendedor) ?? [];
    lista.push(new Date(m.inicio).getTime());
    inicios.set(m.vendedor, lista);
  }
  // Compromissos da agenda própria do vendedor: a call do Téo (40 min) não
  // pode começar a menos de um intervalo antes do compromisso nem antes de
  // terminar o compromisso + o respiro (intervalo - 40 min). Evento que é a
  // própria call do Téo (convite aceito, mesmo início de uma teo_calls ativa
  // do vendedor) fica de fora: quem manda nele é a teo_calls. Call cancelada
  // no mesmo horário não esconde compromisso do vendedor.
  const iniciosTeo = new Map<string, number[]>();
  for (const m of todasCalls ?? []) {
    if (!m.vendedor || m.status === "cancelada") continue;
    iniciosTeo.set(m.vendedor, [...(iniciosTeo.get(m.vendedor) ?? []), new Date(m.inicio).getTime()]);
  }
  const compromissos = new Map<string, Ocupado[]>();
  for (const [v, evs] of externa.porVendedor) {
    const doTeo = iniciosTeo.get(v) ?? [];
    compromissos.set(
      v,
      evs.filter((e) => !doTeo.some((t) => Math.abs(t - e.ini) < 60_000))
    );
  }
  const DURACAO_CALL_MS = 40 * 60_000;
  const naAgendaDele = (ts: number, v: string) => {
    const iv = INTERVALO_MS(v);
    const respiro = Math.max(0, iv - DURACAO_CALL_MS);
    return (compromissos.get(v) ?? []).some((e) =>
      e.exato ? ts < e.fim && ts + DURACAO_CALL_MS > e.ini : ts > e.ini - iv && ts < e.fim + respiro
    );
  };
  const ocupado = (ts: number, v: string, folga = INTERVALO_MS(v)) =>
    (inicios.get(v) ?? []).some((t) => Math.abs(t - ts) < folga) || naAgendaDele(ts, v);
  // Calls de vendedores diferentes podem acontecer no mesmo horário (cada um
  // no seu computador): o Téo oferece os horários mais próximos, sem evitar
  // sobreposição. (De 04/11 a 12/11 ele preferia horário sem call de outro
  // vendedor e as calls do dia ficavam todas em fila; o Fernando pediu pra
  // liberar.)
  const dia = (iso: string) => local(iso).slice(0, 10);
  const carga = new Map<string, number>();
  for (const m of marcadas ?? []) {
    if (m.vendedor) carga.set(`${dia(m.inicio)}|${m.vendedor}`, (carga.get(`${dia(m.inicio)}|${m.vendedor}`) ?? 0) + 1);
  }
  const livresCom = (candidatos: string[]) => {
    const res: { h: string; horario: string; vendedor: string }[] = [];
    for (const h of candidatos) {
      const ts = new Date(h).getTime();
      // Só o vendedor cuja sequência (ou encaixe) gerou o horário: com grades
      // diferentes, o 13h30 do Flávio não vai pro Breno (furaria a sequência dele).
      const donos = candidatos_v.get(h);
      const livres = vendedores.filter((v) => (donos?.has(v) ?? false) && !ocupado(ts, v));
      if (livres.length === 0) continue;
      const [escolhido] = ordemDoDia(livres, (v) => carga.get(`${dia(h)}|${v}`) ?? 0, taxa);
      res.push({ h, horario: local(h), vendedor: escolhido });
    }
    return res;
  };
  // Grade POR VENDEDOR (Gusta, 10/12: Flávio entra 8h e sai 17h, Breno das
  // 10h às 19h; vendedor sem grade própria usa a global). Cada vendedor só
  // recebe call dentro dos blocos da grade dele.
  const grades = new Map<string, number[]>();
  for (const v of vendedores) {
    grades.set(
      v,
      gradeDe(cfg, v)
        .filter((h) => typeof h === "string")
        .map((h) => new Date(h).getTime())
        .sort((a, b) => a - b)
    );
  }
  const noExpediente = (ts: number, v: string) => (grades.get(v) ?? []).some((g) => ts >= g && ts < g + BLOCO_MS);
  const cabe = (ts: number, v: string) =>
    ts > Date.now() + ANTECEDENCIA_MS && diaSP(ts) <= limite && noExpediente(ts, v);
  const candidatos = new Set<string>();
  const candidatos_v = new Map<string, Set<string>>();
  const candidato = (ts: number, v: string) => {
    const iso = new Date(ts).toISOString();
    candidatos.add(iso);
    candidatos_v.set(iso, (candidatos_v.get(iso) ?? new Set<string>()).add(v));
  };
  // Sequência de intervalo em intervalo a partir do começo de cada turno da
  // grade de cada vendedor (Flávio 8h30, 9h30...; Breno 10h30, 11h30...).
  const sequencia = new Map<string, number[]>();
  for (const [v, grade] of grades) {
    const seq: number[] = [];
    for (let i = 0; i < grade.length; i++) {
      if (i > 0 && grade[i] - grade[i - 1] <= BLOCO_MS) continue;
      for (let ts = grade[i]; noExpediente(ts, v); ts += INTERVALO_MS(v)) {
        if (cabe(ts, v)) {
          candidato(ts, v);
          seq.push(ts);
        }
      }
    }
    sequencia.set(v, seq);
  }
  // Um intervalo antes ou depois de cada call já marcada (call fora da
  // sequência, como as do link do Max ou as que o time põe na mão), dentro da
  // grade do mesmo vendedor. Só entra se nenhum horário livre da sequência
  // ficar a menos de um intervalo dele: o Téo não oferece encaixe colado
  // (Gusta 10/12: 20 min livres depois de cada call).
  for (const m of marcadas ?? []) {
    if (!m.vendedor || !grades.has(m.vendedor)) continue;
    const v = m.vendedor;
    const t = new Date(m.inicio).getTime();
    for (const ts of [t - INTERVALO_MS(v), t + INTERVALO_MS(v)]) {
      if (!cabe(ts, v)) continue;
      const colado = (sequencia.get(v) ?? []).some((s) => s !== ts && Math.abs(s - ts) < INTERVALO_MS(v) && !ocupado(s, v));
      if (!colado) candidato(ts, v);
    }
  }
  if (candidatos.size === 0) return [];
  // O mesmo horário pode vir da sequência e de uma call: vale uma vez só.
  const vistos = new Set<string>();
  return livresCom([...candidatos])
    .sort((a, b) => new Date(a.h).getTime() - new Date(b.h).getTime())
    .filter((s) => (vistos.has(s.horario) ? false : (vistos.add(s.horario), true)))
    .map(({ horario, vendedor }) => ({ horario, vendedor }));
}

type CallConvite = {
  id: string;
  nome: string | null;
  inicio: string;
  email: string | null;
  vendedor: string | null;
  resumo: string | null;
  /** evento de um convite anterior (reenvio): é cancelado antes do novo */
  evento_id?: string | null;
};

// Acesso à agenda do organizador (anfitriao@) pela Graph: token do app e a URL
// dos eventos. null quando o Teams/Graph não está configurado.
async function graph(
  supabase: SupabaseClient,
  cfg: Config
): Promise<{ ok: true; base: string; auth: Record<string, string> } | { ok: false; erro: string } | null> {
  if (!cfg.teams_organizador) return null;
  const t = await graphToken(supabase, cfg);
  if (!t?.ok) return t;
  return {
    ok: true,
    base: `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(cfg.teams_organizador)}/events`,
    auth: t.auth,
  };
}

// Convite com a sala fixa do vendedor (link de uma sala que ele mesmo hospeda):
// evento na agenda do organizador, sem reunião online, com o link no local e
// na descrição. A Graph manda o convite pros convidados.
// Reunião do Teams criada direto pela API de reuniões online, em nome do
// organizador (anfitriao@): não depende do calendário aceitar Teams. Lobby
// liberado pra todos, gravação automática e o vendedor como apresentador. Pede a
// permissão de aplicativo OnlineMeetings.ReadWrite.All e a política de acesso
// do Teams (Grant-CsApplicationAccessPolicy) pro anfitriao@; sem elas, a Graph
// responde 403 e quem chamou segue pra sala fixa.
async function criarReuniaoOnline(
  supabase: SupabaseClient,
  cfg: Config,
  k: CallConvite,
  dados: { titulo: string; vendedorEmail?: string | null }
): Promise<{ ok: true; link: string; id: string | null } | { ok: false; erro: string } | null> {
  if (!cfg.teams_organizador_id) return null;
  const g = await graph(supabase, cfg);
  if (!g) return null;
  if (!g.ok) return { ok: false, erro: g.erro };
  const inicio = new Date(k.inicio);
  const fim = new Date(inicio.getTime() + 30 * 60_000);
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${cfg.teams_organizador_id}/onlineMeetings`, {
    method: "POST",
    headers: g.auth,
    body: JSON.stringify({
      subject: dados.titulo,
      startDateTime: inicio.toISOString(),
      endDateTime: fim.toISOString(),
      lobbyBypassSettings: { scope: "everyone", isDialInBypassEnabled: true },
      recordAutomatically: true,
      meetingSpokenLanguageTag: "pt-BR",
      allowedPresenters: dados.vendedorEmail ? "roleIsPresenter" : "organization",
      participants: dados.vendedorEmail
        ? { attendees: [{ upn: dados.vendedorEmail, role: "presenter" }] }
        : undefined,
    }),
  });
  const m = (await res.json().catch(() => null)) as
    | { id?: string; joinWebUrl?: string; error?: { message?: string } }
    | null;
  if (!res.ok || !m?.joinWebUrl) {
    return { ok: false, erro: `reunião online ${res.status}: ${(m?.error?.message ?? "").slice(0, 200)}` };
  }
  return { ok: true, link: m.joinWebUrl, id: m.id ?? null };
}

// Escada de cupons pro Téo (só quando ele vende por aqui). A ordem e os
// limites seguem o roteiro: R$ 2.997 sempre primeiro; R$ 2.797 só na objeção
// de preço; R$ 2.497 só com trava concreta; pediu mais, bônus do Booking e
// não baixa mais. O Téo "vê com a equipe" e volta uns minutos depois.
const CUPOM_ESPERA_MS = 4 * 60_000;

function blocoCupons(cfg: Config): string {
  const lista = (cfg.cupons ?? [])
    .slice()
    .sort((a, b) => a.produto.localeCompare(b.produto) || a.degrau - b.degrau);
  if (!lista.length) return "";
  const pub = (c: Cupom) =>
    c.publico === "aluno"
      ? " Só pra aluno confirmado pelo sistema."
      : c.publico === "aluno_curso"
        ? " Só pra quem comprou curso do combo (imersão, Encontro ou Airbnb do Zero não bastam)."
        : c.publico === "nao_aluno"
          ? " Só pra quem não é aluno."
          : "";
  return [
    "# Cupons (só quando você estiver vendendo por aqui, sem call)",
    "O cupom não é atalho nem isca. Só chega nele quem passou pelo roteiro: ela já contou a dor, já entendeu o que o produto resolve pra ela, quer, e o que trava é o valor. Se ela ainda não viu valor, o próximo passo é o roteiro (entender o caso, vender a viagem), não o cupom. Nunca ofereça cupom de cara, nunca pra quem não falou de preço e nunca cupom fora desta lista.",
    "Ordem: preço da tabela sempre primeiro, no fechamento. Na objeção de preço, primeiro trate o \"caro\" como na seção \"Objeções\" (o total, a parcela ou o retorno? a conta com os números dela). Se mesmo assim o preço continuar travando, aí sim o primeiro degrau. Cada degrau seguinte só com uma nova trava concreta dela (ex.: \"a parcela não cabe\", \"só consigo até tanto\"), um por vez, na ordem.",
    "Como: diga com naturalidade que vai ver com a equipe o que dá pra fazer (ex.: \"deixa eu ver aqui com a equipe se consigo algo melhor pra você, já te volto\"), sem citar valor nem prometer, e chame pedir_cupom. Em alguns minutos a resposta da equipe chega pra você. Nunca diga que a equipe já aprovou antes disso. A partir do segundo degrau, ao voltar, use algo como \"conversei com a equipe e consegui aprovar\".",
    ...lista.map(
      (c) => `- ${c.produto}, degrau ${c.degrau} (${c.codigo}): ${c.condicao}. Quando: ${c.quando}.${pub(c)}`
    ),
    "Depois do último degrau não tem mais desconto: segure o preço e volte pro valor (a dor dela, o retorno, a garantia). Cupom com boleto parcelado não existe: se ela quiser boleto com a condição, chame passar_para_humano (motivo \"comprar\").",
  ].join("\n");
}

function linkComUtm(link: string, utm: string): string {
  return `${link}${link.includes("?") ? "&" : "?"}utm_source=${utm}`;
}

function utmDoLead(especialista: string | null): string {
  if (!especialista) return "teo";
  return primeiroNomeVendedor(especialista)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function textoCondicao(p: CupomPedido): string {
  return [
    `${p.produto}: ${p.condicao} (cupom ${p.codigo})`,
    p.link ? `link: ${p.link}` : "sem link aqui: quando ela topar, chame passar_para_humano (motivo \"comprar\")",
    p.bonus ? "O bônus o time libera depois da compra." : "",
  ]
    .filter(Boolean)
    .join(". ");
}

// O que o Téo sabe do cupom pedido, em toda resposta (fora do cache).
function avisoCupom(p: CupomPedido, respondida: boolean): string {
  if (!respondida) {
    return `CUPOM: você pediu à equipe uma condição pra ela (${p.produto}, cupom ${p.codigo}) e a resposta ainda não chegou. Se ela perguntar, diga que ainda está vendo com a equipe; não cite valor nem prometa.`;
  }
  return [
    `CUPOM APROVADO pela equipe pra ela — ${textoCondicao(p)}.`,
    "Use quando for o próximo passo natural da conversa: se o preço era o que travava, volte com a condição ligada ao que ela contou (a dor, o objetivo) e pergunte se assim fica bom pra começar; o link vai quando ela topar (ou junto, se ela já disse que compra com essa condição). Se a conversa mudou de rumo, siga o rumo e guarde a condição pra quando o preço voltar.",
    "Não volte ao preço da tabela e não desça mais sem uma nova trava concreta (aí é o próximo degrau da seção \"Cupons\", se houver).",
  ].join(" ");
}

// Rodada em que a resposta da "equipe" chega e o lead não escreveu nada desde
// o "vou ver com a equipe".
function instrucaoCupom(p: CupomPedido): string {
  return (
    `[Instrução interna, o lead não vê: a equipe acabou de responder o pedido de condição que você fez. ${avisoCupom(p, true)} ` +
    "Releia a conversa antes de escrever. Se ela está esperando essa resposta, volte agora, curto e natural (ex.: \"consegui uma condição aqui pra você\"), sem textão e sem repetir o que já disse. " +
    "Se ela já comprou, desistiu, pediu pra parar ou a conversa foi pra outro lado, não empurre o cupom: responda só [SEM_RESPOSTA].]"
  );
}

async function pedirCupom(
  supabase: SupabaseClient,
  c: Conversa,
  cfg: Config,
  o: { liberado: boolean; aluno: boolean; alunoCurso: boolean; utm: string },
  args: { codigo: string; motivo: string }
): Promise<string> {
  if (!o.liberado) {
    return "Cupom não está liberado pra este lead (você não está vendendo por aqui): siga com o preço da tabela; condição especial é com o especialista.";
  }
  const lista = cfg.cupons ?? [];
  const cup = lista.find((x) => x.codigo.toUpperCase() === args.codigo.trim().toUpperCase());
  if (!cup) return 'Esse cupom não existe. Use só os códigos da seção "Cupons".';
  if (cup.publico === "aluno" && !o.aluno) {
    return "Esse cupom é só pra aluno confirmado pelo sistema, e o cadastro dela não mostra compra de curso, imersão ou Encontro. Se ela disser que é aluna, peça o e-mail da compra; não peça o cupom agora.";
  }
  if (cup.publico === "aluno_curso" && !o.alunoCurso) {
    return "Esse cupom é só pra quem já comprou curso do combo (imersão, Encontro ou Airbnb do Zero não bastam). Siga com o preço da tabela.";
  }
  if (cup.publico === "nao_aluno" && o.aluno) return "Esse cupom é pra quem não é aluno; ela é aluna e já tem a condição de aluno.";
  const ant = c.cupom_pendente ?? null;
  if (ant && !ant.respondida_em) {
    return "Você já pediu uma condição à equipe e a resposta ainda não chegou. Diga só que ainda está vendo; não peça outra.";
  }
  const ultimo = ant && ant.produto === cup.produto ? ant.degrau : 0;
  if (cup.degrau <= ultimo) return `Ela já tem essa condição ou uma melhor aprovada (${ant!.condicao}). Mantenha essa.`;
  if (cup.degrau > ultimo + 1) {
    const prox = lista.find((x) => x.produto === cup.produto && x.degrau === ultimo + 1);
    return prox
      ? `Um degrau por vez: o próximo é ${prox.codigo} (${prox.condicao}), e só se ela trouxer uma trava concreta de preço.`
      : 'Um degrau por vez, na ordem da seção "Cupons".';
  }
  const agora = new Date();
  const pedido: CupomPedido = {
    codigo: cup.codigo,
    produto: cup.produto,
    degrau: cup.degrau,
    condicao: cup.condicao,
    link: cup.link ? linkComUtm(cup.link, o.utm) : null,
    bonus: cup.bonus ?? false,
    motivo: args.motivo.slice(0, 300),
    pedido_em: agora.toISOString(),
    respondida_em: null,
  };
  const em = new Date(agora.getTime() + CUPOM_ESPERA_MS).toISOString();
  const { error } = await supabase
    .from("teo_conversas")
    .update({ cupom_pendente: pedido, cupom_em: em })
    .eq("contact_id", c.contact_id);
  if (error) return "Não deu pra pedir agora. Siga com o preço da tabela e trate o valor pelo roteiro.";
  c.cupom_pendente = pedido;
  c.cupom_em = em;
  await anotar(
    supabase,
    c.contact_id,
    `🎟️ Téo pediu condição (venda por aqui): ${cup.produto} — ${cup.condicao} (cupom ${cup.codigo}).\nO que trava: ${pedido.motivo}\nEle volta com a condição em ~4 min.${cup.bonus ? "\nSe ela comprar, liberar o bônus." : ""}`
  );
  await log(supabase, "cupom pedido", { contact_id: c.contact_id, nome: c.nome, cupom: cup.codigo, motivo: pedido.motivo });
  return "Pedido feito à equipe. Agora diga, curto e natural, que vai ver com a equipe e já volta (sem citar valor e sem prometer). A resposta chega em alguns minutos.";
}

// Marca no webhook_log de que a reunião já foi ajustada. Muda quando o ajuste
// muda, pra repassar nas reuniões já ligadas: "(pt-BR)" quando o idioma passou
// a ir junto; "sem sala de espera" desde 14/11.
const MARCA_GRAVACAO = "gravação automática ligada (pt-BR, sem sala de espera)";

// App do Teams pro lead que entra pelo celular (o link da call pede o app).
// No lembrete vai só o texto (um link por mensagem: mensagem cheia de link
// parece spam e bloqueio derruba a qualidade do número); os links das lojas
// vão só pra quem disser que não consegue entrar.
const APP_TEAMS =
  "Se for entrar pelo celular, baixe antes o app Microsoft Teams (grátis, na loja do celular): dá pra entrar como convidado, só com o seu nome, sem criar conta. No computador, abre direto no navegador.";
const LOJAS_TEAMS =
  "Android: https://play.google.com/store/apps/details?id=com.microsoft.teams · iPhone: https://apps.apple.com/br/app/microsoft-teams/id1113153706";
const NAO_CONSIGO_ENTRAR_RE =
  /(n[aã]o (consigo|consegui|estou conseguindo|t[oô] conseguindo)|n[aã]o (abre|abriu|carrega|entra|funciona)|\blink\b|aplicativo|\bapp\b|baixar|inv[aá]lido|como (eu )?entro|cad[eê] (a sala|voc[eê]|o link))/i;

// Liga "gravar e transcrever automaticamente" na reunião do Teams da call,
// direto na reunião (vale mesmo pra reunião criada pela agenda e não depende
// do vendedor lembrar). Acha a reunião pelo link quando não temos o id.
// Fixa o idioma falado em pt-BR: sem isso a Teams transcreve como inglês
// (en-US) e a transcrição sai sem sentido.
async function ligarGravacao(
  supabase: SupabaseClient,
  cfg: Config,
  k: { id: string; nome: string | null; meet_url: string | null; reuniao_id?: string | null }
): Promise<"ok" | string> {
  if (!cfg.teams_organizador_id || !k.meet_url?.includes("teams.microsoft.com")) return "sem teams";
  const g = await graph(supabase, cfg);
  if (!g?.ok) return g ? g.erro : "sem graph";
  const base = `https://graph.microsoft.com/v1.0/users/${cfg.teams_organizador_id}/onlineMeetings`;
  let id = k.reuniao_id ?? null;
  if (!id) {
    const filtro = encodeURIComponent(`JoinWebUrl eq '${k.meet_url.replace(/'/g, "''")}'`);
    const r = await fetch(`${base}?$filter=${filtro}`, { headers: g.auth });
    const j = (await r.json().catch(() => null)) as { value?: { id?: string }[]; error?: { message?: string } } | null;
    id = j?.value?.[0]?.id ?? null;
    if (!id) return `reunião não achada (${r.status} ${(j?.error?.message ?? "").slice(0, 120)})`;
  }
  const res = await fetch(`${base}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: g.auth,
    // Sem sala de espera: o lead entra direto (em 12/11 a Caroline ficou
    // "aguardando aprovação" e ninguém aprovou).
    body: JSON.stringify({
      recordAutomatically: true,
      meetingSpokenLanguageTag: "pt-BR",
      lobbyBypassSettings: { scope: "everyone", isDialInBypassEnabled: true },
    }),
  });
  if (!res.ok) {
    const e = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return `PATCH ${res.status}: ${(e?.error?.message ?? "").slice(0, 160)}`;
  }
  return "ok";
}

async function criarComSala(
  supabase: SupabaseClient,
  cfg: Config,
  k: CallConvite,
  dados: { titulo: string; descricao: string; inicio: string; fim: string; convidados: string[]; sala: string; tag?: string }
): Promise<{ ok: true; id: string } | { ok: false; erro: string } | null> {
  const g = await graph(supabase, cfg);
  if (!g) return null;
  if (!g.ok) return { ok: false, erro: g.erro };
  const res = await fetch(g.base, {
    method: "POST",
    headers: g.auth,
    body: JSON.stringify({
      subject: dados.titulo,
      body: { contentType: "text", content: dados.descricao },
      start: { dateTime: dados.inicio, timeZone: "America/Sao_Paulo" },
      end: { dateTime: dados.fim, timeZone: "America/Sao_Paulo" },
      location: { displayName: dados.sala, locationUri: dados.sala },
      attendees: dados.convidados.map((e) => ({ emailAddress: { address: e }, type: "required" })),
      allowNewTimeProposals: false,
      transactionId: `${k.id}-${dados.tag ?? "sala"}`,
    }),
  });
  const ev = (await res.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null;
  if (!res.ok || !ev?.id) return { ok: false, erro: `evento ${res.status}: ${(ev?.error?.message ?? "").slice(0, 200)}` };
  return { ok: true, id: ev.id };
}

// Reunião do Teams pela Microsoft Graph, na agenda do organizador
// ("Canal do Anfitrião"), com o lead e o vendedor convidados. A Graph manda o
// convite por e-mail a cada um. Devolve null se o Teams não está configurado.
async function criarTeams(
  supabase: SupabaseClient,
  cfg: Config,
  k: CallConvite,
  dados: { titulo: string; descricao: string; inicio: string; fim: string; convidados: string[] }
): Promise<{ ok: true; id: string; link: string } | { ok: false; erro: string } | null> {
  const g = await graph(supabase, cfg);
  if (!g) return null;
  if (!g.ok) return { ok: false, erro: g.erro };
  const { base, auth } = g;
  // 1) Cria a reunião SEM convidados (ninguém recebe nada ainda) e confere se
  // veio o link do Teams. Conta nova pode levar horas pra ter o Teams ativo:
  // sem link, apaga em silêncio e quem chamou usa o Meet.
  const res = await fetch(base, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      subject: dados.titulo,
      body: { contentType: "text", content: dados.descricao },
      start: { dateTime: dados.inicio, timeZone: "America/Sao_Paulo" },
      end: { dateTime: dados.fim, timeZone: "America/Sao_Paulo" },
      isOnlineMeeting: true,
      onlineMeetingProvider: "teamsForBusiness",
      allowNewTimeProposals: false,
      transactionId: k.id,
    }),
  });
  type Evento = {
    id?: string;
    isOnlineMeeting?: boolean;
    onlineMeetingProvider?: string;
    onlineMeeting?: { joinUrl?: string } | null;
    error?: { message?: string };
  };
  const ev = (await res.json().catch(() => null)) as Evento | null;
  if (!res.ok || !ev?.id) {
    return { ok: false, erro: `evento ${res.status}: ${(ev?.error?.message ?? "").slice(0, 200)}` };
  }
  // O link do Teams às vezes só aparece uns segundos depois de criar o evento:
  // relê algumas vezes antes de desistir.
  let link = ev.onlineMeeting?.joinUrl;
  let visto: Evento = ev;
  for (let i = 0; !link && i < 4; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const r = await fetch(`${base}/${ev.id}?$select=isOnlineMeeting,onlineMeetingProvider,onlineMeeting`, {
      headers: auth,
    }).catch(() => null);
    const e = (await r?.json().catch(() => null)) as Evento | null;
    if (e) visto = e;
    link = e?.onlineMeeting?.joinUrl;
  }
  if (!link) {
    await fetch(`${base}/${ev.id}`, { method: "DELETE", headers: auth }).catch(() => null);
    // Diagnóstico: o que o calendário do organizador aceita de reunião online.
    const cal = await fetch(
      `${base.replace(/\/events$/, "")}/calendar?$select=allowedOnlineMeetingProviders,defaultOnlineMeetingProvider`,
      { headers: auth }
    ).catch(() => null);
    const c = (await cal?.json().catch(() => null)) as
      | { allowedOnlineMeetingProviders?: string[]; defaultOnlineMeetingProvider?: string; error?: { message?: string } }
      | null;
    return {
      ok: false,
      erro:
        `reunião criada sem link do Teams (isOnlineMeeting=${visto.isOnlineMeeting}, provider=${visto.onlineMeetingProvider}; ` +
        `calendário aceita=${JSON.stringify(c?.allowedOnlineMeetingProviders ?? c?.error?.message ?? null)}, padrão=${c?.defaultOnlineMeetingProvider})`,
    };
  }
  // 2) Com o link garantido, convida o lead e o vendedor (a Graph manda o convite).
  const conv = await fetch(`${base}/${ev.id}`, {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({
      attendees: dados.convidados.map((e) => ({ emailAddress: { address: e }, type: "required" })),
    }),
  });
  if (!conv.ok) {
    await fetch(`${base}/${ev.id}`, { method: "DELETE", headers: auth }).catch(() => null);
    return { ok: false, erro: `convidados ${conv.status}` };
  }
  return { ok: true, id: ev.id, link };
}

// Cria a reunião e manda o convite pro lead e pro vendedor: primeiro pelo
// Teams; se não estiver configurado ou falhar, pelo Google Meet (Apps Script
// em teo_agenda_url). Sem nenhum dos dois, a call fica "marcada" e é tentada
// de novo na próxima rodada.
async function criarConvite(supabase: SupabaseClient, cfg: Config, k: CallConvite): Promise<boolean> {
  // Reenvio: cancela o convite anterior que está na agenda do anfitriao@ (sala
  // fixa ou Teams). A Graph manda o "evento cancelado" pros convidados. Convite
  // antigo do Meet (Apps Script) não está nessa agenda: a Graph responde 404 e
  // segue.
  if (k.evento_id) {
    const g = await graph(supabase, cfg).catch(() => null);
    if (g?.ok) {
      const r = await fetch(`${g.base}/${encodeURIComponent(k.evento_id)}/cancel`, {
        method: "POST",
        headers: g.auth,
        body: JSON.stringify({ comment: "Mudamos a sala da sua call. O convite novo chega em seguida." }),
      }).catch(() => null);
      if (r?.ok) await log(supabase, "convite anterior cancelado", { call_id: k.id, nome: k.nome });
    }
    await supabase.from("teo_calls").update({ evento_id: null }).eq("id", k.id);
  }
  const v = (cfg.vendedores ?? []).find((x) => x.nome === k.vendedor);
  const convidados = [k.email, v?.email].filter((e): e is string => Boolean(e));
  const inicio = `${local(k.inicio)}:00`;
  const fim = `${local(new Date(new Date(k.inicio).getTime() + 30 * 60_000).toISOString())}:00`;
  const titulo = `Canal do Anfitrião: ${k.nome ?? "lead"} e ${k.vendedor ? primeiroNomeVendedor(k.vendedor) : "especialista"}`;
  // O lead também vê a descrição: só o texto neutro. A ficha vai pro vendedor
  // na nota do Unnichat.
  // No Teams a reunião grava sozinha (política "Calls Canal do Anfitrião" do
  // organizador); no Meet, não. Só avisa quando grava de verdade.
  const descricao = (comoEntrar: string, gravada: boolean) =>
    `Papo de 20 min com ${k.vendedor ?? "um especialista"}, do Canal do Anfitrião, pra entender o seu cenário e te mostrar como o curso funciona e se faz sentido pro seu momento. ${comoEntrar}${gravada ? " A conversa é gravada." : ""}`;

  const teams = await criarTeams(supabase, cfg, k, {
    titulo,
    descricao: descricao("É só entrar pelo link do Teams no horário.", true),
    inicio,
    fim,
    convidados,
  }).catch((e) => ({ ok: false as const, erro: e instanceof Error ? e.message : String(e) }));
  if (teams?.ok) {
    await supabase
      .from("teo_calls")
      .update({ status: "convite_enviado", evento_id: teams.id, meet_url: teams.link })
      .eq("id", k.id);
    await log(supabase, "convite enviado", { call_id: k.id, nome: k.nome, convidados, sala: "teams", link: teams.link });
    return true;
  }
  if (teams && !teams.ok) {
    await log(supabase, "teams falhou", { call_id: k.id, nome: k.nome, erro: teams.erro });
  }

  // Sem link do calendário: reunião do Teams pela API de reuniões online (grava
  // sozinha) e o convite como evento comum com o link.
  const online = await criarReuniaoOnline(supabase, cfg, k, { titulo, vendedorEmail: v?.email }).catch((e) => ({
    ok: false as const,
    erro: e instanceof Error ? e.message : String(e),
  }));
  if (online?.ok) {
    const r = await criarComSala(supabase, cfg, k, {
      titulo,
      descricao: descricao(`É só entrar por este link do Teams no horário: ${online.link}`, true),
      inicio,
      fim,
      convidados,
      sala: online.link,
      tag: "online",
    }).catch((e) => ({ ok: false as const, erro: e instanceof Error ? e.message : String(e) }));
    if (r?.ok) {
      await supabase
        .from("teo_calls")
        .update({ status: "convite_enviado", evento_id: r.id, meet_url: online.link, reuniao_id: online.id })
        .eq("id", k.id);
      await log(supabase, "convite enviado", { call_id: k.id, nome: k.nome, convidados, sala: "teams-api", link: online.link });
      return true;
    }
    if (r && !r.ok) await log(supabase, "convite teams-api falhou", { call_id: k.id, nome: k.nome, erro: r.erro });
  } else if (online && !online.ok) {
    await log(supabase, "reunião online falhou", { call_id: k.id, nome: k.nome, erro: online.erro });
  }

  // Sem Teams: a sala fixa do vendedor, se ele tiver uma (teo_config.vendedores[].sala).
  const salaFixa = v?.sala?.trim();
  if (salaFixa) {
    const r = await criarComSala(supabase, cfg, k, {
      titulo,
      descricao: descricao(`É só entrar por este link no horário: ${salaFixa}`, false),
      inicio,
      fim,
      convidados,
      sala: salaFixa,
    }).catch((e) => ({ ok: false as const, erro: e instanceof Error ? e.message : String(e) }));
    if (r?.ok) {
      await supabase
        .from("teo_calls")
        .update({ status: "convite_enviado", evento_id: r.id, meet_url: salaFixa })
        .eq("id", k.id);
      await log(supabase, "convite enviado", { call_id: k.id, nome: k.nome, convidados, sala: "fixa", link: salaFixa });
      return true;
    }
    if (r && !r.ok) await log(supabase, "sala fixa falhou", { call_id: k.id, nome: k.nome, erro: r.erro });
  }

  const { data: ag } = await supabase.rpc("teo_agenda_config");
  const url = (ag as { url?: string } | null)?.url;
  const token = (ag as { token?: string } | null)?.token;
  if (!url || !token) return false;
  const res = await fetch(url, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, titulo, descricao: descricao("É só entrar pelo link do Google Meet no horário.", false), inicio, fim, convidados }),
  });
  const out = (await res.json().catch(() => null)) as { ok?: boolean; id?: string; meet?: string; erro?: string } | null;
  if (!out?.ok) {
    await log(supabase, "convite falhou", { call_id: k.id, nome: k.nome, status: res.status, erro: out?.erro ?? null });
    return false;
  }
  await supabase
    .from("teo_calls")
    .update({ status: "convite_enviado", evento_id: out.id ?? null, meet_url: out.meet ?? null })
    .eq("id", k.id);
  await log(supabase, "convite enviado", { call_id: k.id, nome: k.nome, convidados, sala: "meet", meet: out.meet ?? null });
  return true;
}

function primeiroNomeVendedor(nome: string): string {
  return nome.split(" ")[0];
}

async function marcarCall(
  supabase: SupabaseClient,
  c: Conversa,
  cfg: Config,
  especialista: string | null,
  args: { horario: string; email: string; resumo: string; nome?: string }
): Promise<string> {
  const livres = await horariosLivres(supabase, cfg, especialista, c.contact_id);
  const horario = args.horario.trim().slice(0, 16);
  const slot = livres.find((l) => l.horario === horario);
  const lista = (ls: typeof livres) =>
    ls
      .slice(0, 8)
      .map((l) => `${l.horario} (com ${primeiroNomeVendedor(l.vendedor)})`)
      .join(", ") || "nenhum";
  if (!slot) {
    return `Esse horário não está livre. Livres agora: ${lista(livres)}.`;
  }
  // Nome: contato que chega do WhatsApp sem nome gerava call sem nome (19/11:
  // a venda da Caroline não bateu com a call no painel). Sem nome, não marca:
  // o Téo pergunta e chama de novo (Fernando, 20/11: "Tem que perguntar o
  // nome ao gravar a call").
  const nomeDito = (args.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const nomeOk = nomeDito.length >= 2 && !/[@\d]/.test(nomeDito) ? nomeDito : null;
  const nome = c.nome?.trim() || nomeOk;
  // Sem e-mail no pedido: usa o que já temos (cadastro, disparo, compra). Só
  // volta pra pedir quando não há nenhum.
  let email = args.email.trim().toLowerCase();
  let faltaEmail: string | null = null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const salvo = await emailDoContato(supabase, c);
    if (!salvo) {
      faltaEmail = email
        ? "o e-mail veio inválido: peça de novo"
        : "não temos e-mail deste lead: peça o e-mail (é só pra call entrar na agenda; o link vai por aqui)";
    } else {
      email = salvo.trim().toLowerCase();
    }
  }
  if (!nome || faltaEmail) {
    const faltas = [
      !nome ? "não temos o nome deste lead: pergunte como ele se chama (vai na ficha do especialista)" : null,
      faltaEmail,
    ].filter(Boolean);
    return `Ainda não marquei: ${faltas.join("; e ")}. Peça tudo numa mensagem só e chame marcar_call de novo${!nome ? " com nome" : ""}.`;
  }
  if (!c.nome?.trim() && nomeOk) {
    await supabase.from("teo_conversas").update({ nome: nomeOk }).eq("contact_id", c.contact_id);
  }
  const { data: nova, error } = await supabase
    .from("teo_calls")
    .insert({
      contact_id: c.contact_id,
      nome,
      inicio: `${horario}:00-03:00`,
      email,
      resumo: args.resumo,
      vendedor: slot.vendedor,
    })
    .select("id, nome, inicio, email, vendedor, resumo")
    .single();
  if (error) {
    return /duplicate|unique/i.test(error.message)
      ? `Esse horário acabou de ser ocupado. Livres agora: ${lista(await horariosLivres(supabase, cfg, especialista, c.contact_id))}.`
      : `Não consegui marcar (${error.message}). Diga que vai confirmar o horário e chame passar_para_humano.`;
  }
  const [dia, hora] = horario.split("T");
  const quando = `${dia.slice(8, 10)}/${dia.slice(5, 7)} às ${hora}`;
  await anotar(
    supabase,
    c.contact_id,
    `📅 Call marcada pelo Téo: ${quando} com ${slot.vendedor} — ${email}\n${args.resumo}`
  );
  await log(supabase, "call marcada", { contact_id: c.contact_id, nome, horario, email, vendedor: slot.vendedor });
  // Marcou: a volta combinada (voltar_no_dia), se havia, não precisa mais.
  if (c.call_retorno_em) {
    await supabase.from("teo_conversas").update({ call_retorno_em: null }).eq("contact_id", c.contact_id);
    c.call_retorno_em = null;
  }
  let remarcou = false;
  // Remarcação: a call nova substitui as outras do lead que ainda não
  // aconteceram (senão a antiga continua mandando lembrete e "te esperando").
  // O convite antigo é cancelado na agenda, e a Graph avisa o lead e o vendedor.
  if (nova) {
    const { data: antigas } = await supabase
      .from("teo_calls")
      .select("id, nome, inicio, evento_id")
      .eq("contact_id", c.contact_id)
      .neq("id", nova.id)
      .neq("status", "cancelada")
      .gte("inicio", new Date().toISOString());
    remarcou = (antigas ?? []).length > 0;
    for (const a of antigas ?? []) {
      await supabase.from("teo_calls").update({ status: "cancelada" }).eq("id", a.id);
      if (a.evento_id) {
        const g = await graph(supabase, cfg).catch(() => null);
        if (g?.ok) {
          await fetch(`${g.base}/${encodeURIComponent(a.evento_id)}/cancel`, {
            method: "POST",
            headers: g.auth,
            body: JSON.stringify({ comment: `Sua call foi remarcada para ${quando}. O convite novo chega em seguida.` }),
          }).catch(() => null);
        }
      }
      await log(supabase, "call remarcada", { contact_id: c.contact_id, nome: c.nome, de: a.inicio, para: horario });
    }
  }
  if (nova) await criarConvite(supabase, cfg, nova).catch(() => false);
  // Aviso no celular de quem ativou o sino (Fernando, 18/11): call agendada,
  // com ícone azul de calendário pra não confundir com venda.
  if (nova) {
    await notificarCall({
      id: String(nova.id),
      nome: (nova.nome as string | null) ?? c.nome,
      inicio: String(nova.inicio),
      vendedor: (nova.vendedor as string | null) ?? slot.vendedor,
      remarcada: Boolean(remarcou),
    }).catch(() => null);
  }
  // O link vai pelo WhatsApp já na confirmação, não só no e-mail (Fernando,
  // 18/11: "manda o link pra ele logo depois de gerado na agenda, e depois de
  // novo na hora"). Marca como enviado: quem manda é o Téo, nesta resposta.
  const { data: comLink } = nova
    ? await supabase.from("teo_calls").select("meet_url").eq("id", nova.id).maybeSingle()
    : { data: null };
  const link = (comLink?.meet_url as string | null) ?? null;
  if (nova && link) {
    await supabase.from("teo_calls").update({ link_enviado_em: new Date().toISOString() }).eq("id", nova.id);
  }
  return (
    `Marcado: ${quando} (horário de Brasília) com ${primeiroNomeVendedor(slot.vendedor)}. O convite vai pro e-mail ${email}.` +
    (link
      ? ` Link da sala (mande na confirmação, nesta mesma resposta): ${link}`
      : " O link da sala ainda não saiu: ele vai por aqui antes da call, no lembrete.")
  );
}

// O lead só pode num dia depois de amanhã: em vez de marcar com antecedência,
// o Téo combina de voltar nesse dia às 8h30 com os horários do dia (Fernando,
// 19/11: "Esse negócio de ficar marcando com antecedência grande é queimar
// lead"). Quem retoma é acompanhar(), no dia combinado.
async function combinarRetorno(
  supabase: SupabaseClient,
  c: Conversa,
  cfg: Config,
  args: { dia: string; motivo: string }
): Promise<string> {
  const pedido = args.dia.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pedido)) return "Dia inválido: mande no formato AAAA-MM-DD.";
  const limite = diaSP(Date.now() + HORIZONTE_DIAS * 86400_000);
  if (pedido <= limite) {
    return "Esse dia é hoje ou amanhã: não precisa combinar volta. Ofereça os horários da lista desse dia (se nenhum servir, os mais próximos).";
  }
  const alvo = diasComAgenda(cfg).find((d) => d >= pedido);
  if (!alvo) {
    return "A agenda desse dia ainda não abriu: diga que o especialista fala com ela por aqui pra combinar e chame passar_para_humano (motivo call) com a preferência dela.";
  }
  const em = new Date(`${alvo}T08:30:00-03:00`).toISOString();
  await supabase
    .from("teo_conversas")
    .update({ call_retorno_em: em, atualizado_em: new Date().toISOString() })
    .eq("contact_id", c.contact_id);
  c.call_retorno_em = em;
  await log(supabase, "volta combinada", { contact_id: c.contact_id, nome: c.nome, dia: alvo, pedido, motivo: args.motivo });
  // Quem tinha call e só pode depois de amanhã: a call sai da agenda na hora e
  // o horário vai pra outra pessoa (Fernando, 21/11: "libere espaço").
  const liberadas = await liberarCallsDoLead(supabase, cfg, c.contact_id, "voltar_no_dia");
  const outro = alvo !== pedido ? ` (${diaFala(pedido)} não tem agenda; o primeiro dia com agenda depois é ${diaFala(alvo)})` : "";
  return (
    `Combinado: ${diaFala(alvo)}, de manhã, esta conversa volta pra você com os horários daquele dia${outro}. ` +
    (liberadas ? "A call que ela tinha foi cancelada e o horário liberado (o cancelamento vai pro e-mail dela); diga isso numa frase. " : "") +
    `Diga a ela numa frase que você chama ${diaFala(alvo)} de manhã pra confirmar o horário. Se ela já disse um horário, diga que guardou a preferência e confirma no dia (sem garantir que estará livre). Não explique regra interna de agenda e não marque call pra esse dia.`
  );
}

type CallParaLiberar = {
  id: string;
  contact_id: string;
  nome: string | null;
  inicio: string;
  vendedor: string | null;
  evento_id: string | null;
};
type MotivoLiberacao = "sem_confirmacao" | "lead_desmarcou" | "voltar_no_dia";

// Libera o horário de uma call (Fernando, 21/11: "tô cancelando aqui, se quiser
// a gente remarca depois. E aí deixa em aberto para novas pessoas"): a call vira
// cancelada (o horário volta na hora pra lista do Téo), o convite é cancelado
// na agenda (a Graph avisa o lead e o vendedor por e-mail) e o vendedor recebe
// uma nota. O aviso pro lead no WhatsApp fica com quem chama (na conversa, quem
// fala é o Téo).
async function liberarCall(
  supabase: SupabaseClient,
  cfg: Config,
  k: CallParaLiberar,
  motivo: MotivoLiberacao
): Promise<void> {
  const agoraIso = new Date().toISOString();
  await supabase
    .from("teo_calls")
    .update({ status: "cancelada", liberada_em: agoraIso, liberada_motivo: motivo, liberar_em: null })
    .eq("id", k.id);
  if (k.evento_id) {
    const g = await graph(supabase, cfg).catch(() => null);
    if (g?.ok) {
      await fetch(`${g.base}/${encodeURIComponent(k.evento_id)}/cancel`, {
        method: "POST",
        headers: g.auth,
        body: JSON.stringify({
          comment:
            motivo === "sem_confirmacao"
              ? "Como não tivemos sua confirmação, liberamos este horário. Se quiser remarcar, é só responder no WhatsApp."
              : "Call desmarcada. Se quiser remarcar, é só responder no WhatsApp.",
        }),
      }).catch(() => null);
    }
  }
  const nome = primeiroNome(k.nome);
  const quando = `${diaFala(local(k.inicio).slice(0, 10))} às ${local(k.inicio).slice(11, 16)}`;
  const nota =
    motivo === "sem_confirmacao"
      ? `🔓 Horário liberado: ${nome} não confirmou a call de ${quando} (nem na véspera nem hoje cedo), então o Téo cancelou e o horário voltou pra agenda. Se ${nome} voltar a escrever, o Téo remarca.`
      : motivo === "voltar_no_dia"
        ? `🔓 ${nome} não pode na call de ${quando}: o Téo combinou de voltar no dia que ${nome} pediu e liberou o horário.`
        : `🔓 ${nome} desmarcou a call de ${quando}: o horário voltou pra agenda.`;
  await anotar(supabase, k.contact_id, nota).catch(() => null);
  if (motivo === "sem_confirmacao") {
    // O acompanhamento normal volta, mas não logo em seguida do aviso.
    await supabase.from("teo_conversas").update({ followup_em: agoraIso }).eq("contact_id", k.contact_id);
  }
  await log(supabase, `horário liberado (${motivo})`, {
    contact_id: k.contact_id,
    nome: k.nome,
    vendedor: k.vendedor,
    inicio: k.inicio,
  });
}

// Libera as calls que o lead tem pela frente; devolve quantas.
async function liberarCallsDoLead(
  supabase: SupabaseClient,
  cfg: Config,
  contactId: string,
  motivo: MotivoLiberacao
): Promise<number> {
  const { data } = await supabase
    .from("teo_calls")
    .select("id, contact_id, nome, inicio, vendedor, evento_id")
    .eq("contact_id", contactId)
    .neq("status", "cancelada")
    .gte("inicio", new Date().toISOString());
  for (const k of data ?? []) await liberarCall(supabase, cfg, k as CallParaLiberar, motivo);
  return (data ?? []).length;
}

// desmarcar_call: o lead disse que não vai poder e não quis outro horário.
async function desmarcarCallDoLead(
  supabase: SupabaseClient,
  c: Conversa,
  cfg: Config,
  args: { motivo: string }
): Promise<string> {
  const n = await liberarCallsDoLead(supabase, cfg, c.contact_id, "lead_desmarcou");
  if (!n) return "Este lead não tem call marcada: não há o que desmarcar.";
  await log(supabase, "call desmarcada pelo lead", { contact_id: c.contact_id, nome: c.nome, motivo: args.motivo });
  return "Desmarcado: o horário voltou pra agenda e o cancelamento vai pro e-mail dela. Diga numa frase que tudo bem, que desmarcou, e que quando ela quiser é só chamar aqui que você vê um horário (de preferência no mesmo dia). Não insista agora.";
}

async function garantirTeo(supabase: SupabaseClient, c: Conversa, atendenteId: string): Promise<void> {
  const r = await unnichat(supabase, "GET", `/contact/${c.contact_id}/assign`);
  const atual = (r.body as { data?: { id?: string; name?: string } | null } | null)?.data ?? null;
  if (r.status !== 200 || atual?.id === atendenteId) return;
  // Quem tem call marcada fica com o vendedor da call (o sistema atribui na
  // marcação): não puxa de volta pro Téo.
  if (atual) {
    const { data: call } = await supabase
      .from("teo_calls")
      .select("id")
      .eq("contact_id", c.contact_id)
      .neq("status", "cancelada")
      .gte("inicio", new Date(Date.now() - 2 * 3600_000).toISOString())
      .limit(1);
    if (call?.length) return;
  }
  await unnichat(supabase, "POST", `/contact/${c.contact_id}/assign`, { attendantId: atendenteId });
  await log(supabase, "reatribuído ao Téo", { contact_id: c.contact_id, nome: c.nome, estava_com: atual?.name ?? null });
}

// ---------- iniciativa, acompanhamento e checagem espaçada ----------

// Acompanhamento de quem parou de responder: horas desde o começo do silêncio
// (mesmo dia, D+1, D+3, D+7, D+21). Depois do último, mais 2 dias e a conversa
// fica "encerrado" (sem_resposta); se a pessoa voltar a escrever, o Téo retoma.
// Se num acompanhamento o Téo responde [ENCERRAR] (a pessoa recusou, pediu pra
// não ser chamada ou já comprou a Black), a conversa também fecha
// (sem_interesse): os modelos das etapas seguintes não saem mais. [SEM_RESPOSTA]
// só pula a etapa (ex.: até aqui só veio resposta automática do WhatsApp).
const FOLLOWUP_HORAS_PADRAO = [3, 24, 72, 168, 504];
// Retorno combinado (voltar_no_dia) com a janela fechada: modelo aprovado
// foloow_lembrete_de_retorno, {{1}} = primeiro nome (Foley, 07/12).
const TEMPLATE_RETORNO = "28458644963811764";
// Volta combinada que passou disso sem sair não é mandada sozinha.
const RETORNO_VENCIDO_MS = 12 * 3600_000;
const ENCERRAR_DEPOIS_MS = 48 * 3600_000;
// Entre um acompanhamento e o próximo, no mínimo isto (pra quem já estava
// parado há muito tempo não receber várias etapas em sequência).
const INTERVALO_MINIMO_MS = 20 * 3600_000;

// Brasília não tem horário de verão: UTC-3 fixo.
function horaSP(): number {
  return new Date(Date.now() - 3 * 3600_000).getUTCHours();
}

// Minutos desde a meia-noite em Brasília.
function minutoSP(): number {
  const d = new Date(Date.now() - 3 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

// Chamar alguém por iniciativa (template, acompanhamento, véspera da call) só
// das 8h às 22h30 (Fernando, 19/11: "estende o Téo até 22h30"; era até 21h).
// Responder a quem escreveu vale a qualquer hora.
const INICIATIVA_ATE_MIN = 22 * 60 + 30;
function podeChamar(): boolean {
  const m = minutoSP();
  return m >= 8 * 60 && m < INICIATIVA_ATE_MIN;
}

function proximas8hSP(): Date {
  const dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const alvo = new Date(`${dia}T08:00:00-03:00`);
  return alvo.getTime() > Date.now() ? alvo : new Date(alvo.getTime() + 86400_000);
}

// Conversa parada não precisa ser lida a cada minuto: quanto mais tempo sem
// mensagem, mais espaçada a checagem.
function intervaloDeChecagem(ociosoMs: number): number {
  if (ociosoMs < 2 * 3600_000) return 60_000;
  if (ociosoMs < 24 * 3600_000) return 3 * 60_000;
  if (ociosoMs < 72 * 3600_000) return 10 * 60_000;
  return 30 * 60_000;
}

async function adiar(supabase: SupabaseClient, contactId: string, ms: number): Promise<void> {
  await supabase
    .from("teo_conversas")
    .update({ proxima_checagem: new Date(Date.now() + Math.max(ms, 60_000)).toISOString() })
    .eq("contact_id", contactId);
}

function quando(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// O lead parou de responder (a última mensagem é do Téo ou de automação).
// Decide se é hora do próximo acompanhamento. Com a janela de 24h aberta,
// devolve a instrução pro Téo escrever a mensagem; com ela fechada, manda o
// template da etapa aqui mesmo.
async function acompanhar(
  supabase: SupabaseClient,
  c: Conversa,
  cfg: Config,
  telefone: string,
  ultima: MsgUnnichat | undefined,
  janelaAberta: boolean,
  msgs: MsgUnnichat[]
): Promise<{ status: string; retomar?: string }> {
  const agora = Date.now();
  const ocioso = ultima ? agora - new Date(ultima.date).getTime() : Infinity;

  // Quem tem call marcada espera a call: o lembrete e o vendedor cuidam. Mas é
  // justamente perto da call que a pessoa escreve pra remarcar ou desmarcar:
  // com a call nas próximas 24h, a conversa é lida a cada minuto.
  const { data: call } = await supabase
    .from("teo_calls")
    .select("id, inicio")
    .eq("contact_id", c.contact_id)
    .neq("status", "cancelada")
    .gte("inicio", new Date(agora - 2 * 3600_000).toISOString())
    .order("inicio", { ascending: true })
    .limit(1);
  if (call?.length) {
    const falta = new Date(call[0].inicio as string).getTime() - agora;
    await adiar(supabase, c.contact_id, falta < 24 * 3600_000 ? 60_000 : Math.min(intervaloDeChecagem(ocioso), 10 * 60_000));
    return { status: "call marcada" };
  }

  // Volta combinada (voltar_no_dia): até o dia, nada de acompanhamento; no dia,
  // às 8h30, o Téo retoma com os horários de hoje e a contagem dos
  // acompanhamentos recomeça dali.
  // Se já conversaram no dia combinado (ela escreveu antes das 8h30), a volta
  // já aconteceu: segue o acompanhamento normal.
  if (c.call_retorno_em && ultima) {
    const inicioDoDia = new Date(`${diaSP(new Date(c.call_retorno_em).getTime())}T00:00:00-03:00`).getTime();
    if (new Date(ultima.date).getTime() >= inicioDoDia) {
      await supabase.from("teo_conversas").update({ call_retorno_em: null }).eq("contact_id", c.contact_id);
      c.call_retorno_em = null;
    }
  }
  if (c.call_retorno_em) {
    const alvo = new Date(c.call_retorno_em).getTime();
    if (agora < alvo) {
      await adiar(supabase, c.contact_id, Math.min(alvo - agora, Math.max(intervaloDeChecagem(ocioso), 10 * 60_000)));
      return { status: `volta combinada ${quando(c.call_retorno_em)}` };
    }
    // Volta que passou de 12 h do combinado (ficou presa, como antes do
    // conserto de 07/12): não sai sozinha dias depois com "hoje combinamos".
    // Fica registrada pro Foley propor o que mandar.
    if (agora - alvo > RETORNO_VENCIDO_MS) {
      await supabase.from("teo_conversas").update({ call_retorno_em: null }).eq("contact_id", c.contact_id);
      await log(supabase, "volta combinada vencida (não enviada)", {
        contact_id: c.contact_id,
        nome: c.nome,
        combinado_pra: c.call_retorno_em,
      });
      c.call_retorno_em = null;
      await adiar(supabase, c.contact_id, intervaloDeChecagem(ocioso));
      return { status: "volta combinada vencida (não enviada)" };
    }
    if (!podeChamar()) {
      await adiar(supabase, c.contact_id, proximas8hSP().getTime() - agora);
      return { status: "volta combinada (às 8h)" };
    }
    const agoraIso = new Date().toISOString();
    await supabase
      .from("teo_conversas")
      .update({ call_retorno_em: null, silencio_desde: agoraIso, followup_etapa: 0, followup_em: null, atualizado_em: agoraIso })
      .eq("contact_id", c.contact_id);
    c.call_retorno_em = null;
    c.silencio_desde = agoraIso;
    c.followup_etapa = 0;
    c.followup_em = null;
    if (janelaAberta) {
      return {
        status: "retomar",
        retomar:
          `[Instrução interna, o lead não vê: hoje é o dia em que você combinou de voltar pra marcar a call. ` +
          `Mande UMA mensagem curta: cumprimente, lembre que combinaram de falar hoje e ofereça os três horários de HOJE mais próximos da lista "Horários livres" (com quem é cada um); se hoje não tiver três, complete com os primeiros de amanhã. ` +
          `Se ela já tinha dito um horário preferido pra hoje (veja a conversa) e ele está na lista, ofereça esse primeiro ("o das 16h com o Flávio continua livre, confirmo?"). ` +
          `Se a pessoa disse claramente que não tem interesse, responda só [ENCERRAR].]`,
      };
    }
    // Janela de 24h fechada: o modelo do retorno combinado
    // (foloow_lembrete_de_retorno, "dar sequência ao nosso combinado") abre a
    // conversa; quando ela responder, o Téo oferece os horários do dia. Sem ele,
    // o primeiro modelo de acompanhamento.
    const tpl = TEMPLATE_RETORNO || (cfg.followup_templates ?? [])[0];
    if (!tpl) {
      await log(supabase, "volta combinada sem template", { contact_id: c.contact_id, nome: c.nome });
      return { status: "volta combinada sem template" };
    }
    const r = await unnichat(supabase, "POST", "/meta/templates", {
      phone: telefone,
      templateId: tpl,
      bodyParameters: [{ type: "text", text: primeiroNome(c.nome) }],
    });
    const ok = r.status >= 200 && r.status < 300;
    if (ok) {
      await supabase
        .from("teo_conversas")
        .update({ followup_etapa: 1, followup_em: agoraIso, proxima_checagem: null })
        .eq("contact_id", c.contact_id);
    } else {
      // Não saiu: volta a combinar pra daqui a 30 min.
      await supabase
        .from("teo_conversas")
        .update({ call_retorno_em: new Date(agora + 30 * 60_000).toISOString() })
        .eq("contact_id", c.contact_id);
    }
    await log(supabase, ok ? "volta combinada (template)" : "volta combinada falhou", {
      contact_id: c.contact_id,
      nome: c.nome,
      template: tpl,
      status: r.status,
    });
    return { status: ok ? "volta combinada (template)" : "volta combinada falhou" };
  }

  const horas = cfg.followup_horas?.length ? cfg.followup_horas : FOLLOWUP_HORAS_PADRAO;
  let desde = c.silencio_desde ? new Date(c.silencio_desde).getTime() : NaN;
  if (Number.isNaN(desde)) {
    desde = ultima ? new Date(ultima.date).getTime() : agora;
    await supabase
      .from("teo_conversas")
      .update({ silencio_desde: new Date(desde).toISOString() })
      .eq("contact_id", c.contact_id);
  }
  const etapa = c.followup_etapa ?? 0;
  const ultimoAcomp = c.followup_em ? new Date(c.followup_em).getTime() : null;

  if (etapa >= horas.length) {
    const desdeUltimo = ultimoAcomp ?? desde;
    if (agora - desdeUltimo >= ENCERRAR_DEPOIS_MS) {
      await supabase
        .from("teo_conversas")
        .update({
          estado: "encerrado",
          motivo_humano: "sem_resposta",
          proxima_checagem: new Date(agora + 2 * 3600_000).toISOString(),
          atualizado_em: new Date().toISOString(),
        })
        .eq("contact_id", c.contact_id);
      await log(supabase, "encerrado sem resposta", { contact_id: c.contact_id, nome: c.nome });
      return { status: "encerrado sem resposta" };
    }
    await adiar(supabase, c.contact_id, Math.min(intervaloDeChecagem(ocioso), desdeUltimo + ENCERRAR_DEPOIS_MS - agora));
    return { status: "último acompanhamento enviado" };
  }

  const vence = Math.max(desde + horas[etapa] * 3600_000, ultimoAcomp ? ultimoAcomp + INTERVALO_MINIMO_MS : 0);
  if (agora < vence) {
    await adiar(supabase, c.contact_id, Math.min(intervaloDeChecagem(ocioso), vence - agora));
    return { status: `acompanhamento ${etapa + 1} em ${Math.round((vence - agora) / 60_000)} min` };
  }
  if (!podeChamar()) {
    await adiar(supabase, c.contact_id, proximas8hSP().getTime() - agora);
    return { status: "silêncio (acompanhamento às 8h)" };
  }

  if (janelaAberta) {
    return {
      status: "retomar",
      retomar:
        `[Instrução interna, o lead não vê: o lead não responde desde ${quando(new Date(desde).toISOString())}. ` +
        `Este é o acompanhamento ${etapa + 1} de ${horas.length}. Mande UMA mensagem curta retomando de onde a conversa parou: ` +
        `se você tinha oferecido horários de call, ofereça de novo (pode trocar por outros da lista "Horários livres"), a não ser que você esteja na venda direta (aí retome a venda, não a call, pelo roteiro por permissão: se ela ainda não pediu o preço, não mande preço; retome com um \"quer saber mais?\" ou um \"faz sentido pra você?\" ligado ao que ela contou); ` +
        `se tinha feito uma pergunta, retome por outro ângulo. Nada de cobrar, de "passando pra saber" nem de repetir a mensagem anterior. ` +
        `Responda só [ENCERRAR] (a conversa fecha e não sai mais nenhum acompanhamento; se ela escrever de novo, você responde normalmente) quando procurar de novo for inconveniente: a pessoa disse claramente que não tem interesse, recusou ou pediu pra não ser chamada; você ou alguém do time disse que não ia mais procurar, oferecer ou incomodar, ou combinou que ela chama quando quiser; a ficha diz pra não mandar, não oferecer ou não insistir; ela já tem tudo o que você teria pra oferecer; ou ela não é lead de venda (convidada ou parceira do canal, alguém do time, só suporte). ` +
        `Se só não fizer sentido escrever agora (por exemplo, até aqui só chegou resposta automática do WhatsApp dela), responda só [SEM_RESPOSTA] e esta etapa é pulada.]`,
    };
  }

  // Janela fechada: só template aprovado.
  const tpl = (cfg.followup_templates ?? [])[etapa];
  if (!tpl) {
    await supabase
      .from("teo_conversas")
      .update({ followup_etapa: etapa + 1, followup_em: new Date().toISOString() })
      .eq("contact_id", c.contact_id);
    return { status: `acompanhamento ${etapa + 1} sem template` };
  }
  // Antes de o modelo sair, alguém lê a ficha e o fim da conversa: ele saía às
  // cegas, inclusive pra quem o Téo tinha dito que não ia mais procurar
  // (Thalita, 18, 20 e 24/11; ver revisarAcompanhamento).
  let revisao: RevisaoAcompanhamento;
  try {
    revisao = await revisarAcompanhamento({
      nome: primeiroNome(c.nome),
      ficha: c.ficha,
      msgs,
      etapa: etapa + 1,
      total: horas.length,
      textoDoModelo: (cfg.followup_textos ?? [])[etapa]?.split("{{1}}").join(primeiroNome(c.nome)) ?? null,
    });
  } catch (e) {
    // Sem revisão, o modelo não sai: tenta de novo em 30 min.
    await adiar(supabase, c.contact_id, 30 * 60_000);
    await log(supabase, "acompanhamento: revisão falhou", {
      contact_id: c.contact_id,
      nome: c.nome,
      erro: (e instanceof Error ? e.message : String(e)).slice(0, 300),
    });
    return { status: "acompanhamento: revisão falhou" };
  }
  if (revisao.decisao !== "enviar") {
    const encerrar = revisao.decisao === "encerrar";
    await supabase
      .from("teo_conversas")
      .update(
        encerrar
          ? {
              // sem_interesse: se a pessoa escrever de novo, o Téo responde.
              estado: "encerrado",
              motivo_humano: "sem_interesse",
              proxima_checagem: new Date(agora + 2 * 3600_000).toISOString(),
              atualizado_em: new Date().toISOString(),
            }
          : { followup_etapa: etapa + 1, followup_em: new Date().toISOString(), atualizado_em: new Date().toISOString() }
      )
      .eq("contact_id", c.contact_id);
    const nota = `acompanhamento ${etapa + 1} ${encerrar ? "cancelado" : "pulado"} (revisão)`;
    await log(supabase, nota, {
      contact_id: c.contact_id,
      nome: c.nome,
      template: tpl,
      motivo: revisao.motivo,
      uso: revisao.uso,
    });
    return { status: nota };
  }
  const r = await unnichat(supabase, "POST", "/meta/templates", {
    phone: telefone,
    templateId: tpl,
    bodyParameters: [{ type: "text", text: primeiroNome(c.nome) }],
  });
  const ok = r.status >= 200 && r.status < 300;
  if (ok) {
    await supabase
      .from("teo_conversas")
      .update({
        followup_etapa: etapa + 1,
        followup_em: new Date().toISOString(),
        proxima_checagem: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq("contact_id", c.contact_id);
  } else {
    await adiar(supabase, c.contact_id, 30 * 60_000);
  }
  await log(supabase, ok ? `acompanhamento ${etapa + 1} (template)` : "acompanhamento falhou", {
    contact_id: c.contact_id,
    nome: c.nome,
    template: tpl,
    status: r.status,
    revisao: revisao.motivo,
    uso: revisao.uso,
  });
  return { status: ok ? `acompanhamento ${etapa + 1} (template)` : "acompanhamento falhou" };
}

// Mensagem digitada por um vendedor no painel do Unnichat: sai sem origem (o
// Téo manda pela API, "unniApi"; automação tem origem própria). Template não
// conta: disparo em massa (ex.: a Black) também sai sem origem. Nota interna
// também não.
const TIPOS_DO_VENDEDOR = new Set(["message", "audio", "image", "document", "video"]);
// ---------- notas da equipe (painel, WhatsApp do Téo) ----------

// Nota pro Téo (Fernando, 30/11 23h41; migração 0168): quem está logado no
// painel deixa uma nota numa conversa. O lead nunca vê a nota.
//  - agir: nesta rodada o Téo roda tratar() com a nota como instrução interna
//    e manda a próxima mensagem pela mesma rota do Unnichat (janela de 24 h);
//  - contexto: entra no aviso deste lead em todas as próximas respostas;
//  - elogio/correção: vira linha permanente (data e exemplo) nas instruções
//    extras do Téo (teo_aprende), valendo pra todas as conversas.
interface SaidaNota {
  status: "respondido" | "entregue" | "fora_janela" | "bloqueado" | "erro";
  detalhe: string;
  resposta?: string | null;
}

interface PedidoDaNota {
  id: string;
  texto: string;
  autor: string;
  saida?: SaidaNota;
  /** Vácuo do vendedor: o Téo cobre a resposta sem tirar a conversa do vendedor. */
  vacuo?: { vendedor: string | null; esperaMin: number };
}

interface NotaTeo {
  id: string;
  contact_id: string;
  tipo: "agir" | "contexto" | "elogio" | "correcao";
  texto: string;
  autor: string;
  status: string;
  tentativas: number;
  created_at: string;
}

const MOTIVO_HUMANO_FALA: Record<string, string> = {
  vendedor: "um vendedor assumiu",
  pediu_humano: "o lead pediu uma pessoa",
  preco: "preço",
  comprar: "pra fechar a compra",
  black: "Black",
  call: "call",
  suporte: "suporte",
  limite: "limite de respostas do Téo",
  sem_interesse: "sem interesse",
};

const NOTA_TENTATIVAS = 5;

// Login do painel → nome de quem escreveu a nota (o do Fernando é o e-mail luis.imperator).
const AUTORES_NOTA: Record<string, string> = { "luis.imperator@gmail.com": "Fernando", "fernando@heavydrops.com.br": "Fernando" };

function quemDaNota(autor: string): string {
  if (AUTORES_NOTA[autor.toLowerCase()]) return AUTORES_NOTA[autor.toLowerCase()];
  const nome = autor.split("@")[0].replace(/[._-]+/g, " ").trim();
  return nome ? nome.charAt(0).toUpperCase() + nome.slice(1) : "a equipe";
}

function instrucaoDaNota(p: PedidoDaNota): string {
  return [
    `[Instrução interna da equipe (nota de ${quemDaNota(p.autor)}${/unnichat/i.test(p.autor) ? "" : " no painel"}), o lead não vê: "${p.texto}"`,
    "Faça isso agora: escreva a próxima mensagem pro lead seguindo a nota, no seu jeito de sempre e curta, considerando a conversa toda.",
    "Nunca cite a nota, a equipe, quem pediu nem que alguém mandou você escrever; não copie a nota pro lead, fale com ele.",
    "Preço, condição e link só os das suas regras e tabelas; se a nota pedir algo que só o time decide, siga as regras (passar_para_humano).",
    "Se não fizer sentido mandar nada agora (ex.: o lead já resolveu isso), devolva a resposta vazia.]",
  ].join(" ");
}

// Notas desta conversa pro aviso do lead (contexto e pedidos de ação; elogio e
// correção já estão nas instruções extras). A nota em execução vai na
// instrução final, então fica de fora daqui.
async function notasDaConversa(supabase: SupabaseClient, contactId: string, menos?: string): Promise<string | null> {
  const { data } = await supabase
    .from("teo_notas")
    .select("id, tipo, texto, autor, status, created_at")
    .eq("contact_id", contactId)
    .in("tipo", ["contexto", "agir"])
    .order("created_at", { ascending: false })
    .limit(12);
  const lista = ((data ?? []) as Pick<NotaTeo, "id" | "tipo" | "texto" | "autor" | "status" | "created_at">[])
    .filter((n) => n.id !== menos)
    .reverse();
  if (!lista.length) return null;
  const linhas = lista.map((n) => {
    const quandoFoi = local(n.created_at);
    const quem = quemDaNota(n.autor);
    if (n.tipo === "contexto") return `- (${quandoFoi}, ${quem}) ${n.texto}`;
    const situacao =
      n.status === "respondido"
        ? "pedido de ação, já feito"
        : n.status === "fora_janela"
          ? "pedido de ação que não deu pra fazer na hora (janela fechada): faça quando o lead voltar a escrever, se ainda fizer sentido"
          : n.status === "pendente" || n.status === "processando"
            ? "pedido de ação, ainda pendente"
            : "pedido de ação";
    return `- (${quandoFoi}, ${quem}, ${situacao}) ${n.texto}`;
  });
  return `# Notas da equipe sobre esta conversa (internas: o lead nunca vê; siga sem citar a nota nem a equipe)\n${linhas.join("\n")}`;
}

async function marcarNota(supabase: SupabaseClient, id: string, campos: Record<string, unknown>): Promise<void> {
  await supabase
    .from("teo_notas")
    .update({ ...campos, atualizado_em: new Date().toISOString() })
    .eq("id", id);
}

// Exemplo pro aprendizado: a última mensagem do Téo nesta conversa antes da nota.
async function exemploDaConversa(supabase: SupabaseClient, n: NotaTeo): Promise<string> {
  const msgs = await historico(supabase, n.contact_id).catch(() => [] as MsgUnnichat[]);
  const antes = msgs.filter((m) => new Date(m.date).getTime() <= new Date(n.created_at).getTime());
  const doTeo = [...antes].reverse().find((m) => m.senderBy === "user" && m.origin === "unniApi" && (m.message ?? "").trim());
  const doLead = [...antes].reverse().find((m) => m.senderBy === "contact" && (m.message ?? "").trim());
  const corta = (t: string) => {
    const x = t.replace(/\s+/g, " ").trim();
    return x.length > 220 ? `${x.slice(0, 220)}…` : x;
  };
  const partes = [
    doLead ? `o lead disse "${corta(doLead.message!)}"` : null,
    doTeo ? `o Téo respondeu "${corta(doTeo.message!)}"` : null,
  ].filter(Boolean);
  return partes.length ? partes.join("; ") : "sem mensagem do Téo antes da nota";
}

async function cuidarDasNotas(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  const travadaAntes = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data, error } = await supabase
    .from("teo_notas")
    .select("id, contact_id, tipo, texto, autor, status, tentativas, created_at")
    .or(`status.eq.pendente,and(status.eq.processando,atualizado_em.lt.${travadaAntes})`)
    .order("created_at", { ascending: true })
    .limit(10);
  if (error) throw new Error(error.message);
  const feitas: string[] = [];
  for (const n of (data ?? []) as NotaTeo[]) {
    const agora = new Date().toISOString();
    if (n.tipo === "contexto") {
      await marcarNota(supabase, n.id, {
        status: "entregue",
        entregue_em: agora,
        detalhe: "o Téo usa nas próximas respostas desta conversa",
      });
      feitas.push(`contexto ${n.id.slice(0, 8)}`);
      continue;
    }
    if (n.tipo === "elogio" || n.tipo === "correcao") {
      // Processando antes de gravar a regra: se cair no meio, não duplica a linha.
      if (n.status === "processando") {
        await marcarNota(supabase, n.id, { status: "erro", detalhe: "caiu no meio; confira as instruções do Téo antes de mandar de novo" });
        continue;
      }
      await marcarNota(supabase, n.id, { status: "processando", tentativas: n.tentativas + 1 });
      const { data: conv } = await supabase.from("teo_conversas").select("nome").eq("contact_id", n.contact_id).maybeSingle();
      const exemplo = await exemploDaConversa(supabase, n);
      const dia = new Date(n.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      const linha = `- (${n.tipo === "elogio" ? "Elogio" : "Correção"}, ${dia}, ${quemDaNota(n.autor)}, conversa com ${primeiroNome((conv as { nome: string | null } | null)?.nome ?? null)}) ${n.texto.replace(/\s+/g, " ").trim()} ${n.tipo === "elogio" ? "Repita isso." : "Não repita o erro."} Exemplo: ${exemplo}.`;
      const { error: e2 } = await supabase.rpc("teo_aprende", { p_linha: linha });
      await marcarNota(
        supabase,
        n.id,
        e2
          ? { status: "erro", detalhe: `não gravou nas regras do Téo: ${e2.message}`.slice(0, 300) }
          : { status: "entregue", entregue_em: agora, detalhe: "virou regra permanente do Téo (vale em todas as conversas)" }
      );
      if (!e2) await log(supabase, "aprendizado da nota", { contact_id: n.contact_id, tipo: n.tipo, linha });
      feitas.push(`${n.tipo} ${n.id.slice(0, 8)}`);
      continue;
    }
    // agir
    const { data: conv } = await supabase.from("teo_conversas").select(CAMPOS_CONVERSA).eq("contact_id", n.contact_id).maybeSingle();
    if (!conv) {
      await marcarNota(supabase, n.id, { status: "bloqueado", detalhe: "essa conversa não está mais com o Téo" });
      continue;
    }
    await marcarNota(supabase, n.id, { status: "processando", tentativas: n.tentativas + 1, detalhe: "o Téo está lendo a conversa" });
    const pedido: PedidoDaNota = { id: n.id, texto: n.texto, autor: n.autor };
    const r = await tratar(supabase, conv as unknown as Conversa, cfg, pedido);
    const s = pedido.saida;
    if (!s) {
      // Conversa travada por outra rodada (ou saída sem status): tenta na próxima.
      const desiste = n.tentativas + 1 >= NOTA_TENTATIVAS;
      await marcarNota(
        supabase,
        n.id,
        desiste
          ? { status: "erro", detalhe: `o Téo não conseguiu pegar a conversa (${r}) em ${NOTA_TENTATIVAS} tentativas` }
          : { status: "pendente", detalhe: `tenta de novo na próxima rodada (${r})` }
      );
    } else {
      await marcarNota(supabase, n.id, {
        status: s.status,
        detalhe: s.detalhe.slice(0, 500),
        ...(s.resposta !== undefined ? { resposta: s.resposta } : {}),
        ...(s.status === "respondido" || s.status === "entregue" ? { entregue_em: new Date().toISOString() } : {}),
        ...(s.status === "respondido" ? { respondido_em: new Date().toISOString() } : {}),
      });
    }
    await log(supabase, "nota agir", { contact_id: n.contact_id, nota: n.id, resultado: r, status: s?.status ?? null });
    feitas.push(`agir ${n.id.slice(0, 8)}: ${r}`);
  }
  return feitas;
}

function ehDoVendedor(m: MsgUnnichat): boolean {
  return m.senderBy === "user" && !m.origin && TIPOS_DO_VENDEDOR.has(m.type);
}

// ---------- conversa do vendedor (Gusta, 17/12) ----------
// Template mandado à mão por um vendedor no Unnichat ("Oi Luiz, tentei te
// ligar...") chega sem origin, igual a disparo em massa (aula ao vivo, Black).
// Diferença prática (amostra de 120 conversas, 17/12): o do vendedor é curto
// (23 a 83 caracteres), sem link e sem negrito; o de disparo tem 116+ ou link.
// Modelos que só o vendedor usa entram em teo_config.templates_vendedor (sem
// deploy).
const TEMPLATE_VENDEDOR_MAX = 100;
const TEMPLATES_VENDEDOR = new Set([
  "1390055686418633", // "Oi X, tentei te ligar, mas sem sucesso. Prefere falar por aqui?"
  "2094916437792257", // "Opa X, tá podendo falar agora?"
  "2378688632938377", // "Ei X, desistiu do projeto de gestão por temporada?"
  "1308926341125998", // "Olá X, tá por aí?"
  "1069179655591787", // "Conseguiu ver minha mensagem anterior?"
  "1677952009943628", // "imagino que tá corrido por ai né? Tem algum horário melhor"
]);
const VENDEDOR_MSG_MS = 48 * 3600_000;
const VENDEDOR_NOTA_MS = 7 * 24 * 3600_000;
const VENDEDOR_CALL_MS = 7 * 24 * 3600_000;

function textoDoTemplate(m: MsgUnnichat): string {
  const comps = (m.templateComponents ?? []) as { type?: string; text?: string }[];
  return (Array.isArray(comps) ? comps : []).map((x) => x?.text ?? "").join("\n").trim();
}

function templateDoVendedor(m: MsgUnnichat, cfg?: Config): boolean {
  if (m.senderBy !== "user" || m.origin || m.type !== "template") return false;
  const id = (m as unknown as { templateId?: string }).templateId ?? "";
  const extras = ((cfg as unknown as { templates_vendedor?: string[] } | undefined)?.templates_vendedor ?? []).map(String);
  if (id && (TEMPLATES_VENDEDOR.has(id) || extras.includes(id))) return true;
  const t = textoDoTemplate(m);
  return t.length > 0 && t.length <= TEMPLATE_VENDEDOR_MAX && !/https?:\/\/|\*/.test(t);
}

// Nota interna do vendedor: a análise da call ("📋 Próximo passo"), nota
// "#call"/"#faltou", ou texto escrito à mão depois que a conversa já passou por
// um vendedor (aviso "Conversa atribuída ao <vendedor>"). As notas dos robôs
// começam com emoji (🤖 📞 ⚠️ 📅 🎥…) ou com "Comprou " (robô do Airbnb do Zero,
// que anota antes de qualquer vendedor; caso Larissa Barbosa, 17/12) e não contam.
const NOTA_DE_ROBO_RE = /^(Comprou |Ficha |Téo |Max )/;
function notaDoVendedor(m: MsgUnnichat, vendedorJaEntrou: boolean): boolean {
  if (m.senderBy !== "user" || m.type !== "note") return false;
  const t = (m.message ?? "").trim();
  if (!t) return false;
  if (t.startsWith("📋 Próximo passo") || t.startsWith("#")) return true;
  return vendedorJaEntrou && /^[\p{L}\p{N}"'(@]/u.test(t) && !NOTA_DE_ROBO_RE.test(t);
}

function atribuidaAVendedor(m: MsgUnnichat, cfg: Config): boolean {
  if (m.senderBy !== "platform") return false;
  const t = semAcento(m.message ?? "").toLowerCase();
  if (!t.includes("atribuida")) return false;
  return (cfg.vendedores ?? []).some((v) => v.nome && t.includes(semAcento(v.nome).toLowerCase()));
}

async function donoVendedor(
  supabase: SupabaseClient,
  c: Conversa,
  cfg: Config,
  msgs: MsgUnnichat[],
  transferiuEm: number
): Promise<string | null> {
  const agora = Date.now();
  let vendedorJaEntrou = false;
  let achou: string | null = null;
  for (const m of msgs) {
    if (atribuidaAVendedor(m, cfg)) vendedorJaEntrou = true;
    const t = new Date(m.date).getTime();
    if (t <= transferiuEm) continue;
    const idade = agora - t;
    if (idade < VENDEDOR_MSG_MS && (ehDoVendedor(m) || templateDoVendedor(m, cfg)))
      achou = `vendedor escreveu às ${local(m.date)}`;
    else if (idade < VENDEDOR_NOTA_MS && notaDoVendedor(m, vendedorJaEntrou)) achou = `nota do vendedor de ${local(m.date)}`;
  }
  if (achou) return achou;
  const { data: call } = await supabase
    .from("teo_calls")
    .select("inicio, vendedor")
    .eq("contact_id", c.contact_id)
    .neq("status", "cancelada")
    .not("passou_vendedor_em", "is", null)
    .gte("inicio", new Date(Math.max(agora - VENDEDOR_CALL_MS, transferiuEm)).toISOString())
    .lte("inicio", new Date(agora - 30 * 60_000).toISOString())
    .order("inicio", { ascending: false })
    .limit(1);
  if (call?.length) return `call com ${call[0].vendedor ?? "o vendedor"} em ${local(call[0].inicio as string)}`;
  return null;
}

function primeiroNome(nome: string | null): string {
  return (nome ?? "").trim().split(/\s+/)[0] || "tudo bem";
}

async function tratar(supabase: SupabaseClient, c: Conversa, cfg: Config, pedido?: PedidoDaNota): Promise<string> {
  const pegou = await supabase.rpc("teo_lock", { p_contact: c.contact_id, p_segundos: 180 });
  if (!pegou.data) return "travada";
  // Nota "Agir agora" (pedido): cada saída sem resposta diz no status da nota
  // por que o Téo não agiu, em vez de falhar calado.
  const barra = (status: SaidaNota["status"], detalhe: string, retorno: string): string => {
    if (pedido) pedido.saida = { status, detalhe };
    return retorno;
  };
  try {
    // A fila é lida no começo da rodada. Quando duas rodadas se sobrepõem (às
    // 8h, com muitos acompanhamentos, uma rodada passa de 1 min), a segunda
    // tinha a conversa antiga e mandava o mesmo acompanhamento de novo. Com a
    // trava na mão, relê a conversa e segue com o que está no banco agora.
    const { data: atual } = await supabase
      .from("teo_conversas")
      .select(`${CAMPOS_CONVERSA}, ativo, proxima_checagem`)
      .eq("contact_id", c.contact_id)
      .maybeSingle();
    if (!atual) return "sumiu";
    const fresca = atual as unknown as Conversa & { ativo: boolean; proxima_checagem: string | null };
    if (pedido && !fresca.ativo) return barra("bloqueado", "o Téo está desligado nesta conversa", "nota: Téo desligado aqui");
    if (pedido?.vacuo && (fresca.estado !== "humano" || fresca.motivo_humano !== "vendedor"))
      return barra("bloqueado", `a conversa não está mais com o vendedor (estado: ${fresca.estado})`, "vácuo: saiu do vendedor");
    if (pedido && !pedido.vacuo && fresca.estado === "humano")
      return barra(
        "bloqueado",
        `a conversa está com o time${fresca.motivo_humano ? ` (${MOTIVO_HUMANO_FALA[fresca.motivo_humano] ?? fresca.motivo_humano})` : ""}${fresca.black_vendedor ? `, com ${primeiroNome(fresca.black_vendedor)}` : ""}: o Téo não responde por cima do vendedor`,
        "nota: conversa com o time"
      );
    if (!fresca.ativo || (!pedido?.vacuo && !["novo", "em_conversa", "encerrado"].includes(fresca.estado)))
      return barra("bloqueado", `a conversa não está com o Téo (estado: ${fresca.estado})`, "mudou de estado");
    if (!pedido && fresca.proxima_checagem && new Date(fresca.proxima_checagem).getTime() > Date.now()) return "já tratada";
    c = fresca;
    // Comprador da Imersão: o Téo não conversa nem marca call até a turma
    // acontecer (migração 0151). Depois, se ele escrever, a entrada reabre.
    const turmaImersao = await imersaoPendente(supabase, c.telefone);
    if (turmaImersao && pedido?.vacuo)
      return barra("bloqueado", "comprou a Imersão: o Téo não fala com ele até a turma", "vácuo: comprador da Imersão");
    if (turmaImersao) {
      if (c.estado !== "encerrado" || c.motivo_humano !== "imersao") {
        await supabase
          .from("teo_conversas")
          .update({ estado: "encerrado", motivo_humano: "imersao", atualizado_em: new Date().toISOString() })
          .eq("contact_id", c.contact_id);
        await log(supabase, "comprador da Imersão: o Téo sai", { contact_id: c.contact_id, nome: c.nome, turma: turmaImersao });
      }
      await adiar(supabase, c.contact_id, 24 * 3600_000);
      return barra(
        "bloqueado",
        `comprou a Imersão: o Téo não fala com ele até a turma (${turmaImersao.slice(8, 10)}/${turmaImersao.slice(5, 7)})`,
        "comprador da Imersão"
      );
    }
    const msgs: MsgUnnichat[] = await historico(supabase, c.contact_id);
    const reais = msgs.filter((m) => m.senderBy !== "platform");
    const ultima = reais[reais.length - 1];
    const doLead = reais.filter((m) => m.senderBy === "contact");
    const ultimaDoLead = doLead[doLead.length - 1];
    const janelaAberta = Boolean(
      ultimaDoLead && Date.now() - new Date(ultimaDoLead.date).getTime() < JANELA_MS
    );
    // Um vendedor escreveu na conversa depois da última mensagem do Téo: a
    // conversa é dele agora, o Téo sai sem responder por cima.
    const doVendedor = [...reais].reverse().find(ehDoVendedor);
    const ultimaApi = [...reais].reverse().find((m) => m.senderBy === "user" && m.origin === "unniApi");
    // Black: o que o vendedor escreveu antes de o Téo retomar (ele parou de
    // responder) não devolve a conversa pra ele; só o que escrever depois.
    const retomouEm = c.black_retomou_em ? new Date(c.black_retomou_em).getTime() : 0;
    // Transferência pro Téo no Unnichat (Gusta, 11/12): mesma ideia, o que o
    // vendedor escreveu antes de transferir (ex.: "manda mensagem pro Téo") não
    // devolve a conversa pra ele.
    const transferiuEm = c.transferido_teo_em ? new Date(c.transferido_teo_em).getTime() : 0;
    // Primeira rodada depois de o Téo retomar uma conversa da Black (ele ainda
    // não mandou nada desde a retomada).
    const primeiraAposRetomada =
      retomouEm > 0 &&
      !reais.some((m) => m.senderBy === "user" && m.origin === "unniApi" && new Date(m.date).getTime() > retomouEm);
    // Conversa do vendedor (Gusta, 17/12 12h23: "o Téo está se intrometendo nas
    // negociações"; casos Lindauria e Luisa). Sem pedido de gente do time (nota
    // agir, transferência pro Téo), o Téo não manda NADA sozinho (resposta,
    // acompanhamento, volta combinada) quando o vendedor está na conversa:
    // escreveu ou mandou template à mão nas últimas 48 h, deixou nota (dele ou
    // a análise "📋 Próximo passo" da call) nos últimos 7 dias, ou teve call
    // com o lead nos últimos 7 dias ("depois da call, o follow-up é seu"). Só a
    // transferência explícita pro Téo no Unnichat zera isso.
    if (!pedido) {
      const dono = await donoVendedor(supabase, c, cfg, msgs, transferiuEm);
      if (dono) {
        await supabase
          .from("teo_conversas")
          .update({ estado: "humano", motivo_humano: "vendedor", atualizado_em: new Date().toISOString() })
          .eq("contact_id", c.contact_id);
        await log(supabase, "vendedor assumiu", { contact_id: c.contact_id, nome: c.nome, por: dono });
        return "vendedor assumiu";
      }
    }
    if (
      !pedido?.vacuo &&
      doVendedor &&
      Date.now() - new Date(doVendedor.date).getTime() < 48 * 3600_000 &&
      new Date(doVendedor.date).getTime() > Math.max(retomouEm, transferiuEm) &&
      (!ultimaApi || new Date(doVendedor.date).getTime() > new Date(ultimaApi.date).getTime())
    ) {
      await supabase
        .from("teo_conversas")
        .update({ estado: "humano", motivo_humano: "vendedor", atualizado_em: new Date().toISOString() })
        .eq("contact_id", c.contact_id);
      await log(supabase, "vendedor assumiu", { contact_id: c.contact_id, nome: c.nome });
      return barra(
        "bloqueado",
        "um vendedor escreveu na conversa (no Unnichat) depois do Téo: ela passou pro time e o Téo não responde por cima",
        "vendedor assumiu"
      );
    }
    const telefone = c.telefone;
    if (!telefone) return barra("erro", "a conversa não tem telefone no Téo", "sem telefone");

    let abrir = false;
    let retomar: string | undefined;
    let acompanhamento = false;
    const ocioso = ultima ? Date.now() - new Date(ultima.date).getTime() : Infinity;
    // Cupom pedido "à equipe" (pedir_cupom): até cupom_em o Téo está "vendo";
    // depois, a condição está aprovada e ele volta com ela quando fizer sentido.
    let cupom = c.cupom_pendente ?? null;
    // Condição oferecida por modelo (esperar_ok): o lead respondeu depois do
    // modelo, então agora o Téo "pede pro supervisor" e volta em alguns minutos.
    if (
      cupom &&
      !cupom.respondida_em &&
      cupom.esperar_ok &&
      ultimaDoLead &&
      new Date(ultimaDoLead.date).getTime() > new Date(cupom.pedido_em).getTime()
    ) {
      const agoraIso = new Date().toISOString();
      cupom = { ...cupom, esperar_ok: false, pedido_em: agoraIso };
      c.cupom_pendente = cupom;
      c.cupom_em = new Date(Date.now() + CUPOM_ESPERA_MS).toISOString();
      await supabase
        .from("teo_conversas")
        .update({ cupom_pendente: cupom, cupom_em: c.cupom_em })
        .eq("contact_id", c.contact_id);
      await log(supabase, "cupom pedido (resposta ao modelo)", { contact_id: c.contact_id, nome: c.nome, cupom: cupom.codigo });
    }
    const cupomEm = c.cupom_em ? new Date(c.cupom_em).getTime() : 0;
    const cupomEsperando = Boolean(cupom && !cupom.respondida_em) && Date.now() < cupomEm;
    const cupomChegou = Boolean(cupom && !cupom.respondida_em) && !cupomEsperando;
    let cupomAgora = false;
    if (!pedido && c.estado === "encerrado") {
      // Encerrado por falta de resposta ou porque a pessoa recusou: só volta se
      // ela escrever de novo.
      const voltou = ultima?.senderBy === "contact" && ultima.id !== c.ultima_msg_tratada;
      // template_falhou: a abertura foi recusada 2x (número que a Unnichat não
      // acha); só volta se a pessoa escrever.
      const retomavel =
        c.motivo_humano === "sem_resposta" || c.motivo_humano === "sem_interesse" || c.motivo_humano === "template_falhou";
      if (!retomavel || !voltou) {
        await adiar(supabase, c.contact_id, retomavel ? 2 * 3600_000 : 24 * 3600_000);
        return "encerrado";
      }
    }
    if (pedido) {
      // Nota "Agir agora": o Téo fala agora, seguindo a nota. Texto livre só
      // com a janela de 24 h da API aberta (última mensagem do lead).
      if (!janelaAberta) {
        const desde = ultimaDoLead
          ? `a última mensagem do lead foi ${quando(ultimaDoLead.date)}`
          : "o lead ainda não escreveu nesta conversa";
        return barra(
          "fora_janela",
          `${desde}; a API do WhatsApp só deixa mandar texto livre até 24 h depois. A nota fica como contexto: quando o lead escrever, o Téo segue ela`,
          "nota: janela fechada"
        );
      }
      retomar = pedido.vacuo ? instrucaoVacuo(pedido.vacuo) : instrucaoDaNota(pedido);
    } else if (c.estado === "novo") {
      if (!janelaAberta) {
        if (c.template_em) return "aguardando resposta do template";
        // Acabou de entrar. Se a automação do Unnichat mandou a boas-vindas
        // (com o "Confirmar"), dá ~10 min pro lead abrir a janela; se não
        // mandou, o Téo abre no primeiro minuto. O minuto de folga cobre a
        // boas-vindas, que sai ~45 s depois que a pessoa entra.
        const boasVindas = reais.some((m) => m.senderBy === "user" && m.origin === "automation");
        if (Date.now() - new Date(c.criado_em).getTime() < (boasVindas ? 10 : 1) * 60_000) {
          return "esperando a janela abrir";
        }
        if (!podeChamar()) {
          await adiar(supabase, c.contact_id, proximas8hSP().getTime() - Date.now());
          return "silêncio (template às 8h)";
        }
        if (!cfg.template_abertura_id) return "sem template";
        const r = await unnichat(supabase, "POST", "/meta/templates", {
          phone: telefone,
          templateId: cfg.template_abertura_id,
          bodyParameters: [{ type: "text", text: primeiroNome(c.nome) }],
        });
        const ok = r.status >= 200 && r.status < 300;
        // Recusa da Unnichat (4xx, ex.: "Contact not found!" com telefone mal
        // cadastrado) pela 2ª vez seguida: para de tentar (Fernando, 19/11).
        // Até aqui o Téo insistia de 6 em 6 h pra sempre: Jucimar, Edgard e
        // Geovanna desde 15/11. Falha da Unnichat fora do ar (5xx, timeout)
        // continua tentando.
        const recusou = r.status >= 400 && r.status < 500;
        const parar = recusou && /^template 4\d\d/.test(c.erro ?? "");
        await supabase
          .from("teo_conversas")
          .update({
            template_em: ok ? new Date().toISOString() : null,
            estado: ok ? "em_conversa" : parar ? "encerrado" : "novo",
            ...(parar ? { motivo_humano: "template_falhou" } : {}),
            erro: ok ? null : `template ${r.status}: ${JSON.stringify(r.body).slice(0, 300)}`,
            atualizado_em: new Date().toISOString(),
          })
          .eq("contact_id", c.contact_id);
        await log(supabase, ok ? "template enviado" : parar ? "template falhou 2x: parou" : "template falhou", {
          contact_id: c.contact_id,
          nome: c.nome,
          status: r.status,
        });
        // Falhou: sem espera, o Téo tentava de novo a cada minuto (31 vezes em
        // 30 min, Geovanna em 15/11). Espera 6 h antes da 2ª tentativa.
        if (!ok) await adiar(supabase, c.contact_id, parar ? 24 * 3600_000 : 6 * 3600_000);
        return ok ? "template" : parar ? "template falhou 2x: parou" : "template falhou";
      }
      // Janela aberta: se o lead acabou de escrever, espera juntar as mensagens.
      if (ultima?.senderBy === "contact" && Date.now() - new Date(ultima.date).getTime() < ESPERA_MS) {
        return "esperando o lead terminar";
      }
      // Contato antigo de um vendedor (o time já tinha falado com ele antes de
      // ele escrever agora) e ainda atribuído a esse vendedor: o vendedor tem
      // ESPERA_VENDEDOR_MS pra responder antes de o Téo entrar. Se ele escrever
      // nesse tempo, a trava "vendedor assumiu" acima devolve a conversa pra ele
      // (Bárbara, 17/11: o Breno respondeu no mesmo minuto e o Téo atravessou).
      // Lead novo atribuído na hora pela automação do Unnichat não tem histórico
      // do time e não espera.
      const entrou = new Date(c.criado_em).getTime();
      const espera = entrou + ESPERA_VENDEDOR_MS - Date.now();
      if (
        espera > 0 &&
        (cfg.vendedores ?? []).length > 0 &&
        reais.some((m) => m.senderBy === "user" && new Date(m.date).getTime() < entrou - 3600_000)
      ) {
        const r = await unnichat(supabase, "GET", `/contact/${c.contact_id}/assign`);
        const dono = (r.body as { data?: { id?: string; name?: string } | null } | null)?.data ?? null;
        // Só vendedor ativo do rodízio (quem saiu, como a Priscila, não responde).
        const vendedor = dono?.id ? (cfg.vendedores ?? []).find((v) => v.atendente_id === dono.id) : undefined;
        if (r.status === 200 && vendedor) {
          await adiar(supabase, c.contact_id, espera);
          return `esperando o vendedor responder (${primeiroNome(vendedor.nome)})`;
        }
      }
      // A automação do Unnichat acabou de mandar a pesquisa (flow): espera até
      // 15 min a pessoa responder, em vez de abrir com as mesmas perguntas por
      // cima. Respondida a pesquisa, a última mensagem passa a ser do lead.
      if (
        ultima?.type === "flow" &&
        ultima.senderBy === "user" &&
        Date.now() - new Date(ultima.date).getTime() < 15 * 60_000
      ) {
        return "esperando a pesquisa";
      }
      abrir = ultima?.senderBy !== "contact";
    } else {
      // O lead escreveu depois da última mensagem do Téo? Conta mesmo que uma
      // automação do Unnichat tenha mandado algo depois (ex.: o lead clica em
      // "Confirmar" e a automação manda a pesquisa por cima).
      // Nota interna (ficha, "📅 Call marcada") não é resposta: se o envio
      // falhou depois da nota (Unnichat 502), o lead continua esperando
      // (Claudia, 11/11: a nota da call fazia o Téo achar que já tinha respondido).
      const ultimaDoTeo = [...reais]
        .reverse()
        .find((m) => m.senderBy === "user" && m.origin !== "automation" && m.type !== "note");
      const pendente =
        Boolean(ultimaDoLead) &&
        ultimaDoLead!.id !== c.ultima_msg_tratada &&
        (!ultimaDoTeo || new Date(ultimaDoLead!.date).getTime() > new Date(ultimaDoTeo.date).getTime());
      // Black: o vendedor não respondeu em 10 min e o Téo ainda não falou
      // desde então — ele responde a dúvida agora.
      const retomaBlack =
        Boolean(c.black_retomou_em) &&
        janelaAberta &&
        !reais.some(
          (m) => m.senderBy === "user" && m.origin === "unniApi" && new Date(m.date).getTime() > new Date(c.black_retomou_em!).getTime()
        );
      if (retomaBlack && !pendente) {
        retomar =
          "O especialista não respondeu a tempo. Responda você, agora, a dúvida que o lead trouxe sobre a Black (está no histórico), com as informações do MODO BLACK FRIDAY.";
      } else if (!pendente && cupomEsperando) {
        await adiar(supabase, c.contact_id, cupomEm - Date.now());
        return "vendo com a equipe (cupom)";
      } else if (!pendente && cupomChegou && janelaAberta && (podeChamar() || ocioso < 30 * 60_000)) {
        // A "equipe" respondeu e o lead não escreveu desde o "vou ver": o Téo
        // volta com a condição, se ainda fizer sentido (não conta como acompanhamento).
        retomar = instrucaoCupom(cupom!);
        cupomAgora = true;
      } else if (!pendente && cupomChegou && janelaAberta) {
        await adiar(supabase, c.contact_id, proximas8hSP().getTime() - Date.now());
        return "cupom fica pras 8h";
      } else if (!pendente) {
        // Volta combinada ainda de pé: o lead respondeu a promessa ("ok",
        // "obrigada") e o Téo, com razão, não respondeu. A última mensagem fica
        // sendo do lead e a conversa parava aqui como "já tratada" pra sempre:
        // a volta nunca saía (William, Fernanda, Ana Carolina e mais 13 entre
        // 23/11 e 07/12). Com volta combinada de antes do dia, segue pro
        // acompanhar(), que manda no dia (Foley, 07/12).
        const voltaDePe =
          Boolean(c.call_retorno_em) &&
          Boolean(ultima) &&
          new Date(ultima!.date).getTime() <
            new Date(`${diaSP(new Date(c.call_retorno_em!).getTime())}T00:00:00-03:00`).getTime();
        if (ultima?.senderBy === "contact" && !voltaDePe) {
          await adiar(supabase, c.contact_id, intervaloDeChecagem(ocioso));
          return "já tratada";
        }
        // Quem já comprou a Black (deste ano ou do passado) não recebe
        // acompanhamento: não há nada pra vender (Fernando, 18/11). Com a janela
        // aberta, o aviso da compra já faz o Téo responder [ENCERRAR]; com ela
        // fechada, o template saía direto (André, 11, 13 e 17/11). Se ele
        // escrever de novo, a entrada reabre a conversa e o Téo pergunta como ajudar.
        if (!janelaAberta && blackAtiva(cfg)) {
          const cadastro = await carregarLead(supabase, c).catch(() => null);
          const comprou = await acharCompraDaBlack(supabase, emailsDaConversa(cadastro?.email ?? null, msgs), c.telefone).catch(
            () => null
          );
          if (comprou) {
            await supabase
              .from("teo_conversas")
              .update({ estado: "encerrado", motivo_humano: "ja_comprou", atualizado_em: new Date().toISOString() })
              .eq("contact_id", c.contact_id);
            await log(supabase, "acompanhamento cancelado (já comprou a Black)", { contact_id: c.contact_id, nome: c.nome });
            return "já comprou a Black: sem acompanhamento";
          }
        }
        // Diagnóstico (convite/ficha): sem acompanhamento de venda; quem cuida
        // do lembrete é o robô do Foley.
        const dAc = diagAtivo(cfg);
        if (dAc && (await diagDoLead(supabase, dAc, c.telefone).catch(() => null))) {
          await adiar(supabase, c.contact_id, 6 * 3600_000);
          return "diagnóstico: sem acompanhamento";
        }
        // O lead parou de responder: é hora de acompanhar?
        const a = await acompanhar(supabase, c, cfg, telefone, ultima, janelaAberta, msgs);
        if (!a.retomar) return a.status;
        retomar = a.retomar;
        acompanhamento = true;
      } else {
        if (
          ultima?.type === "flow" &&
          ultima.senderBy === "user" &&
          Date.now() - new Date(ultima.date).getTime() < 15 * 60_000
        ) {
          return "esperando a pesquisa";
        }
        if (ultima?.senderBy === "contact" && Date.now() - new Date(ultima.date).getTime() < ESPERA_MS) {
          return "esperando o lead terminar";
        }
        if (!janelaAberta) {
          await adiar(supabase, c.contact_id, intervaloDeChecagem(ocioso));
          return "janela fechada";
        }
      }
    }

    const lead = await carregarLead(supabase, c);
    if (!lead.nome) lead.nome = c.nome;
    const doTime = (await vendedorDoLead(supabase, cfg, c.contact_id)) ?? especialistaDaConversa(msgs, cfg);
    // Sem call e sem ninguém do time na conversa: o vendedor que já recebeu o
    // lead numa passagem da Black. A oferta de horário e a próxima passagem vão
    // pra mesma pessoa (senão cada passagem caía num vendedor diferente).
    const daBlack =
      c.black_vendedor && (cfg.vendedores ?? []).some((v) => v.nome === c.black_vendedor) ? c.black_vendedor : null;
    const especialista = pedido?.vacuo ? pedido.vacuo.vendedor : doTime ?? daBlack;
    // A automação "Lista de Espera 2.0" tira o atendente e sorteia um vendedor
    // quando o lead clica nos botões dela. Enquanto o Téo responde, a conversa
    // é dele, a não ser que alguém do time já tenha conversado com o lead.
    if (!doTime && cfg.atendente_id && !pedido?.vacuo) await garantirTeo(supabase, c, cfg.atendente_id);
    // O sorteado do teste continua do Téo mesmo depois de uma passagem da Black
    // (black_vendedor); só sai do teste se tiver call ou conversa com alguém do time.
    // Venda direta do dia (teo_config.venda_direta_ate): todo lead sem especialista
    // é do Téo até o fim do prazo, sem sorteio e sem marcar o lead pra depois.
    // Depois do prazo (Fernando, 14/11): quem o Téo atendeu na venda direta, e
    // quem recebeu o disparo pros alunos, continua com ele até o próximo dia útil
    // às 10h; sem compra até lá, volta o fluxo de call.
    const disparo = await disparoDoLead(supabase, c.telefone).catch(() => null);
    // Triagem dos leads (Fernando, 26/11, "acho que as reclamações do Flávio e
    // do Breno procedem"): desde 05/11, aluno do A5E chamado pela onda deu 0
    // venda em 32 calls e quem acabou de fazer a Imersão, 0 em 9. Esses não
    // recebem call: o Téo vende por mensagem (call só se pedirem). Quem já
    // está com alguém do time segue com o time.
    // Aluno da onda: a call (subir pro especialista) é só pra quem mostrar
    // interesse na Black (Fernando, 26/11: "O Téo podia subir quem for aluno
    // A5E, só quem tiver interesse na black"); isso vai em avisoDisparo.
    const imersaoDepois = disparo
      ? null
      : ((await supabase.rpc("teo_imersao_depois", { p_telefone: c.telefone }).then((r) => r.data, () => null)) as
          | string
          | null);
    const semCall =
      !doTime && imersaoDepois
        ? `fez a Imersão de ${imersaoDepois.slice(8, 10)}/${imersaoDepois.slice(5, 7)} há poucos dias; logo depois do evento a call não vende (Fernando, 26/11)`
        : null;
    const semDono = blackAtiva(cfg) && !doTime && !especialista;
    const prazoDia = cfg.venda_direta_ate ? new Date(cfg.venda_direta_ate).getTime() : 0;
    const prorrogacao = prazoDia ? proximoDiaUtil10h(prazoDia) : 0;
    const vendaDiaGlobal = semDono && Date.now() < prazoDia;
    const prazoConversa = Math.max(
      c.venda_direta_ate ? new Date(c.venda_direta_ate).getTime() : 0,
      disparo ? prorrogacao : 0
    );
    const vendaDia = vendaDiaGlobal || (semDono && Date.now() < prazoConversa);
    if (vendaDiaGlobal && prorrogacao && prazoConversa < prorrogacao) {
      await supabase
        .from("teo_conversas")
        .update({ venda_direta_ate: new Date(prorrogacao).toISOString() })
        .eq("contact_id", c.contact_id);
    }
    // Vácuo do vendedor: a venda é dele; o Téo não vende nem fala de preço.
    const vendaTeo =
      !pedido?.vacuo &&
      (vendaDia ||
      (Boolean(semCall) && blackAtiva(cfg)) ||
      (blackAtiva(cfg) && !doTime && (c.venda_teo === true || !especialista)
        ? await sortearVendaTeo(supabase, cfg, c).catch(() => false)
        : false));
    // Aluno pelo cadastro (tag) ou por compra de curso no e-mail do cadastro ou
    // num e-mail que o lead mandou na conversa (assim o Téo confirma sozinho).
    const alunoPorTag = lead.tags.some((t) => ALUNO_TAG.test(t.trim()));
    const callMarcada = await callMarcadaDoLead(supabase, c.contact_id).catch(() => null);
    const callLiberada = callMarcada ? null : await callLiberadaDoLead(supabase, c.contact_id).catch(() => null);
    // Já comprou a Black? (e-mails do lead ou o telefone do WhatsApp)
    const jaComprouBlack = blackAtiva(cfg)
      ? await acharCompraDaBlack(supabase, emailsDaConversa(lead.email ?? null, msgs), c.telefone).catch(() => null)
      : null;
    const emailsDoLead = blackAtiva(cfg) && !alunoPorTag ? emailsDaConversa(lead.email ?? null, msgs) : [];
    const compraDeCurso =
      blackAtiva(cfg) && !alunoPorTag
        ? await acharCompraDeCurso(supabase, emailsDoLead, c.telefone).catch(() => null)
        : null;
    // Tem o Max? (Black, Anfitrião 5 Estrelas, Gigantes ou Max avulso: compra, tag ou e-mail)
    const temMax =
      Boolean(jaComprouBlack) ||
      lead.tags.some((t) => MAX_TAG.test(t.trim())) ||
      (compraDeCurso && ehCurso(compraDeCurso.produto) ? MAX_RE.test(compraDeCurso.produto) : false) ||
      (await (async () => {
        const emails = emailsDaConversa(lead.email ?? null, msgs);
        return Boolean(await acharCompraDeCurso(supabase, emails, c.telefone, MAX_RE, NAO_CURSO_RE));
      })().catch(() => false));
    const upgrade =
      blackAtiva(cfg) && !jaComprouBlack
        ? await comprasDoUpgrade(supabase, emailsDaConversa(lead.email ?? null, msgs), c.telefone).catch(() => null)
        : null;
    // Áudios recentes (do lead e do time) viram texto antes de o Téo ler.
    const ouvidos = await ouvirAudios(supabase, msgs).catch(() => 0);
    if (ouvidos) await log(supabase, "áudio ouvido", { contact_id: c.contact_id, nome: c.nome, audios: ouvidos });
    // Imagens (print de erro, comprovante, foto do imóvel) viram leitura em texto.
    const vistas = await verImagens(supabase, msgs).catch(() => 0);
    if (vistas) await log(supabase, "imagem vista", { contact_id: c.contact_id, nome: c.nome, imagens: vistas });
    // Diagnóstico com o Fernando: só quem recebeu o convite ou tem ficha.
    const dCfg = diagAtivo(cfg);
    const diag = dCfg ? await diagDoLead(supabase, dCfg, c.telefone).catch(() => null) : null;
    const diagLivres = diag && dCfg ? await horariosDiag(supabase, dCfg, c.contact_id).catch(() => []) : [];
    const diagMarcado = diag ? await agendadoDoLead(supabase, c.contact_id).catch(() => null) : null;
    const res = await rodarTeo({
      msgs,
      lead,
      mapas: await mapasDosCursos(supabase),
      contexto: cfg.contexto,
      precos: cfg.precos ?? "",
      extras: [
        cfg.instrucoes_extras ?? "",
        !diag && blackAtiva(cfg)
          ? blocoBlack({
              plantao: plantaoBlack(),
              fds: fimDeSemana(),
              aluno: alunoPorTag || Boolean(compraDeCurso),
              retomou: Boolean(c.black_retomou_em),
              semEspecialista: !especialista,
              vendaTeo,
              vendaDia,
            })
          : "",
        !diag && vendaTeo ? blocoCupons(cfg) : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      avisoDoLead: diag
        ? [
            blocoDiag({ lead: diag, livres: diagLivres, duracao: dCfg?.duracao ?? 45, agendado: diagMarcado }),
            await notasDaConversa(supabase, c.contact_id, pedido?.id).catch(() => null),
          ]
            .filter(Boolean)
            .join("\n\n")
        : [
          callMarcada ? avisoCallMarcada(callMarcada) : null,
          callLiberada ? avisoCallLiberada(callLiberada) : null,
          temMax ? AVISO_MAX : null,
          temMax && !callMarcada ? AVISO_PERGUNTE_MAX : null,
          jaComprouBlack
            ? avisoJaComprouBlack(jaComprouBlack)
            : blackAtiva(cfg) && !compraDeCurso
              ? avisoEmailsSemCompra(emailsDoLead)
              : null,
          !jaComprouBlack && compraDeCurso && !ehCurso(compraDeCurso.produto)
            ? `Black, condição de aluno: confirmada pela compra de "${compraDeCurso.produto}" (quem fez imersão, foi a um Encontro ou comprou o Airbnb do Zero também é aluno). Se antes nesta conversa você passou o preço de quem não é aluno (R$ 8.997), corrija com naturalidade e sem esconder: estava errado, a condição dela é a de aluno. Ela ainda não tem o Anfitrião 5 Estrelas: no upgrade, a Black é o jeito de ter o Anfitrião 5 Estrelas, o Gigantes e todo o resto pelo preço de aluno.`
            : null,
          // Condição de R$ 2.997 pra quem tem ou teve Gigantes desligada (Fernando,
          // 17/11: "essa condição não vale"; era exceção de 14/11 que virou
          // regra). Quem é ou foi do Gigantes paga como aluno.
          GIGANTES_2997_ATIVA && upgrade?.temGigantes
            ? avisoJaTemGigantes(Boolean(upgrade.recente), utmDoLead(especialista))
            : null,
          upgrade?.recente ? avisoCompraRecente(upgrade.recente, utmDoLead(especialista)) : null,
          disparo && /airbnb do zero/i.test(disparo.produto ?? "")
            ? avisoDisparoAirbnbDoZero(disparo)
            : disparo && blackAtiva(cfg) && !jaComprouBlack
              ? avisoDisparo(disparo, vendaTeo)
              : null,
          cupom ? avisoCupom(cupom, !cupomEsperando) : null,
          await notasDaConversa(supabase, c.contact_id, pedido?.id).catch(() => null),
        ]
          .filter(Boolean)
          .join("\n\n") || null,
      ficha: c.ficha,
      abrir,
      retomar,
      acompanhamento,
      especialista: diag ? "Fernando" : especialista ? primeiroNomeVendedor(especialista) : null,
      semCall: diag ? null : semCall,
      horariosLivres: diag
        ? diagLivres.map((h) => `${h} (com Fernando)`)
        : (await horariosLivres(supabase, cfg, especialista, c.contact_id)).map(
            (l) => `${l.horario} (com ${primeiroNomeVendedor(l.vendedor)})`
          ),
      proximoDiaAgenda: diag ? null : (() => {
        const d = proximoDiaComAgenda(cfg);
        return d ? `${diaFala(d)}, ${d}` : null;
      })(),
      marcarCall: (args) =>
        diag && dCfg
          ? marcarDiag(supabase, dCfg, c, diag, args)
          : pedido?.vacuo && !especialista
            ? Promise.resolve(
                "Não marque por aqui: não sei com qual especialista é esta conversa. Diga que o especialista já confirma o horário com ele, sem prometer nada."
              )
            : marcarCall(supabase, c, cfg, especialista, args),
      voltarNoDia: diag || pedido?.vacuo ? undefined : (args) => combinarRetorno(supabase, c, cfg, args),
      desmarcarCall: (args) =>
        diag ? desmarcarDiag(supabase, c.contact_id, args.motivo) : desmarcarCallDoLead(supabase, c, cfg, args),
      // Fernando, 18/11: o Téo não corrige o vendedor na frente do lead; o
      // recado vai numa nota da conversa.
      avisarVendedor: async (recado) => {
        await anotar(supabase, c.contact_id, `🤖 Recado do Téo pro especialista: ${recado}`);
        await log(supabase, "recado pro vendedor", { contact_id: c.contact_id, nome: c.nome, recado });
      },
      pedirCupom: diag || pedido?.vacuo ? undefined : (args) =>
        pedirCupom(
          supabase,
          c,
          cfg,
          {
            liberado: vendaTeo,
            aluno: alunoPorTag || Boolean(compraDeCurso),
            alunoCurso: alunoPorTag || (compraDeCurso ? ehCurso(compraDeCurso.produto) : false),
            utm: utmDoLead(especialista),
          },
          args
        ),
    });
    if (res.bloqueado?.length) {
      await log(supabase, "recado interno barrado", {
        contact_id: c.contact_id,
        nome: c.nome,
        partes: res.bloqueado.map((x) => x.slice(0, 500)),
        enviadas: res.mensagens,
      });
    }

    // Retomou a conversa da Black e não tem nada a dizer (ex.: o lead só
    // agradeceu depois de pagar), ou só quer passar de volta: devolve em
    // silêncio pro vendedor. Sem isso, a conversa ficava em loop: o Téo
    // pulava o acompanhamento a cada minuto ou passava e retomava a cada 10.
    if (!pedido && primeiraAposRetomada && res.mensagens.length === 0) {
      const v = (cfg.vendedores ?? []).find((x) => x.nome === c.black_vendedor);
      await supabase
        .from("teo_conversas")
        .update({
          estado: "humano",
          motivo_humano: "vendedor",
          ultima_msg_tratada: ultimaDoLead?.id ?? c.ultima_msg_tratada,
          ficha: [c.ficha, res.ficha].filter(Boolean).join("\n") || null,
          atualizado_em: new Date().toISOString(),
        })
        .eq("contact_id", c.contact_id);
      if (v?.atendente_id) await unnichat(supabase, "POST", `/contact/${c.contact_id}/assign`, { attendantId: v.atendente_id });
      if (res.humano) await anotar(supabase, c.contact_id, `🤖 Téo devolveu pro time — ${res.humano.resumo}`);
      await log(supabase, "black: téo devolveu ao vendedor (nada a responder)", {
        contact_id: c.contact_id,
        nome: c.nome,
        vendedor: c.black_vendedor ?? null,
        humano: res.humano ?? null,
        uso: res.uso ?? null,
      });
      return "devolveu ao vendedor";
    }

    // Vácuo do vendedor: preço e condição são do vendedor. Se mesmo assim saiu
    // valor na resposta, nada vai pro lead; fica a nota pro vendedor.
    if (pedido?.vacuo && res.mensagens.some((t) => PRECO_RE.test(t))) {
      await anotar(
        supabase,
        c.contact_id,
        `🤖 Téo (vácuo do vendedor): o lead está esperando resposta há ${pedido.vacuo.esperaMin} min úteis e o assunto é preço/condição, então o Téo não respondeu. É com você.`
      );
      return barra("bloqueado", `resposta barrada (falava de preço): ${res.mensagens.join(" / ").slice(0, 300)}`, "vácuo: barrado (preço)");
    }

    const enviadas: string[] = [];
    for (const [i, texto] of res.mensagens.entries()) {
      if (i > 0) await new Promise((r) => setTimeout(r, 1500));
      try {
        await enviarTexto(supabase, telefone, texto);
      } catch (e) {
        // Nota: o que o Unnichat recusou vai pro status (com o que já saiu).
        if (pedido) {
          pedido.saida = {
            status: "erro",
            detalhe: `o Unnichat recusou o envio${enviadas.length ? ` depois de ${enviadas.length} mensagem(ns)` : ""}: ${(e instanceof Error ? e.message : String(e)).slice(0, 220)}`,
            resposta: enviadas.join("\n\n") || null,
          };
        }
        throw e;
      }
      enviadas.push(texto);
    }

    const respostas = c.respostas + 1;
    let humano = res.humano;
    if (!humano && !pedido?.vacuo && respostas >= cfg.max_respostas) {
      humano = { motivo: "limite", resumo: "O Téo chegou no limite de respostas desta conversa." };
    }
    const ficha = [c.ficha, res.ficha].filter(Boolean).join("\n") || null;
    // Black no fim de semana: o time não trabalha. O Téo anota o que é do time
    // e segue com a conversa (não passa pro vendedor nem para de responder);
    // segunda 9h, cuidarDaBlack passa pro vendedor.
    const ficaComTeo =
      Boolean(humano) && blackAtiva(cfg) && fimDeSemana() && MOTIVOS_DO_VENDEDOR.includes(humano?.motivo ?? "");
    // Diagnóstico: nunca passa pro vendedor (Gusta, 04/12: Flávio e Breno fora);
    // fica com o Téo e o robô do Foley avisa os sócios pela nota/log.
    const vaiProTime = ficaComTeo || diag ? null : humano;
    // Acompanhamento com [ENCERRAR]: a pessoa recusou ou pediu pra não ser
    // chamada. Fecha a conversa pra não sair o modelo da próxima etapa.
    const recusou =
      Boolean(retomar) && !pedido && !cupomAgora && !humano && res.mensagens.length === 0 && Boolean(res.encerrar);
    // Cupom: a resposta da "equipe" chegou nesta rodada (o Téo usou ou guardou);
    // ainda esperando, a próxima checagem é quando ela chega.
    const cupomAgoraPedido = c.cupom_pendente && !c.cupom_pendente.respondida_em ? c.cupom_pendente : null;
    const cupomRespondido =
      cupomChegou && cupom && cupomAgoraPedido?.pedido_em === cupom.pedido_em
        ? { ...cupom, respondida_em: new Date().toISOString() }
        : null;
    const esperaCupom =
      cupomAgoraPedido && !cupomRespondido && c.cupom_em && new Date(c.cupom_em).getTime() > Date.now() ? c.cupom_em : null;
    await supabase
      .from("teo_conversas")
      .update({
        // Vácuo do vendedor: a conversa continua com o vendedor.
        estado: pedido?.vacuo ? "humano" : vaiProTime ? "humano" : recusou ? "encerrado" : "em_conversa",
        motivo_humano: pedido?.vacuo ? "vendedor" : vaiProTime?.motivo ?? (recusou ? "sem_interesse" : null),
        ultima_msg_tratada: ultimaDoLead?.id ?? c.ultima_msg_tratada,
        ultima_resposta_em: new Date().toISOString(),
        respostas,
        ficha,
        erro: null,
        atualizado_em: new Date().toISOString(),
        ...(pedido?.vacuo ? {} : { proxima_checagem: recusou ? new Date(Date.now() + 2 * 3600_000).toISOString() : esperaCupom }),
        ...(cupomRespondido ? { cupom_pendente: cupomRespondido } : {}),
        // Acompanhamento conta a etapa; resposta a quem escreveu zera o silêncio.
        // A volta com o cupom não é acompanhamento: não mexe na contagem.
        ...(cupomAgora || pedido
          ? {}
          : retomar
            ? { followup_etapa: (c.followup_etapa ?? 0) + 1, followup_em: new Date().toISOString() }
            : { followup_etapa: 0, silencio_desde: null, followup_em: null }),
      })
      .eq("contact_id", c.contact_id);

    if (pedido?.vacuo) {
      const v = pedido.vacuo.vendedor ? primeiroNomeVendedor(pedido.vacuo.vendedor) : "especialista";
      const partes = [
        `🤖 Téo cobriu o vácuo (o lead esperava resposta há ${pedido.vacuo.esperaMin} min úteis). A conversa continua com você, ${v}.`,
        res.mensagens.length ? `O Téo mandou: ${res.mensagens.join(" / ")}` : "O Téo leu e achou melhor não mandar nada.",
        humano ? `Fica com você: ${humano.resumo}` : null,
      ].filter(Boolean);
      await anotar(supabase, c.contact_id, partes.join("\n"));
    } else if (diag && humano) {
      await anotar(supabase, c.contact_id, `🤖 Téo (diagnóstico): precisa dos sócios — ${humano.motivo}\n${humano.resumo}`);
      await log(supabase, "diagnóstico: precisa dos sócios", { contact_id: c.contact_id, nome: c.nome, humano });
    } else if (ficaComTeo && humano) {
      await anotar(
        supabase,
        c.contact_id,
        `🤖 Téo (fim de semana): fica pro time na segunda, a conversa segue com o Téo até lá — motivo: ${humano.motivo}\n${humano.resumo}${ficha ? `\n\nFicha:\n${ficha}` : ""}`
      );
    } else if (humano && blackAtiva(cfg) && plantaoBlack() && humano.motivo !== "suporte") {
      await passarNaBlack(supabase, cfg, c, especialista, humano.resumo, ficha);
    } else if (humano) {
      await anotar(
        supabase,
        c.contact_id,
        `🤖 Téo passou pro time — motivo: ${humano.motivo}\n${humano.resumo}${ficha ? `\n\nFicha:\n${ficha}` : ""}`
      );
    } else if (res.ficha) {
      await anotar(supabase, c.contact_id, `🤖 Ficha do Téo: ${res.ficha}`);
    }
    if (pedido) {
      const passou = humano ? `; passou pro time (${humano.motivo})${ficaComTeo ? ", fim de semana: segue com o Téo" : ""}` : "";
      pedido.saida = res.mensagens.length
        ? { status: "respondido", detalhe: `mandou ${res.mensagens.length} mensagem(ns) pelo Unnichat${passou}`, resposta: res.mensagens.join("\n\n") }
        : {
            status: "entregue",
            detalhe: `o Téo leu a nota e achou melhor não mandar nada agora${passou}. Ela fica como contexto nas próximas respostas`,
          };
    }
    const nota = pedido?.vacuo
      ? res.mensagens.length
        ? "vácuo do vendedor: téo respondeu"
        : "vácuo do vendedor: não mandou nada"
      : pedido
      ? res.mensagens.length
        ? "agiu pela nota da equipe"
        : "nota da equipe: não mandou nada"
      : humano
      ? "passou pro time"
      : abrir
        ? "abriu conversa"
        : cupomAgora
          ? res.mensagens.length
            ? "voltou com o cupom"
            : "cupom guardado (conversa mudou)"
          : retomar
          ? res.mensagens.length
            ? `acompanhamento ${(c.followup_etapa ?? 0) + 1} (texto)`
            : recusou
              ? `acompanhamento ${(c.followup_etapa ?? 0) + 1} pulado (encerrado: sem interesse)`
              : `acompanhamento ${(c.followup_etapa ?? 0) + 1} pulado`
          : "respondeu";
    await log(supabase, nota, {
      contact_id: c.contact_id,
      nome: c.nome,
      recebida: ultimaDoLead?.message ?? null,
      enviadas: res.mensagens,
      humano,
      ...(ficaComTeo ? { fds: true } : {}),
      uso: res.uso ?? null,
    });
    return humano ? `humano (${humano.motivo}${ficaComTeo ? ", fim de semana: segue com o Téo" : ""})` : nota;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await supabase
      .from("teo_conversas")
      .update({ erro: msg.slice(0, 500), atualizado_em: new Date().toISOString() })
      .eq("contact_id", c.contact_id);
    await log(supabase, "erro", { contact_id: c.contact_id, nome: c.nome, erro: msg.slice(0, 500) });
    if (pedido && !pedido.saida) pedido.saida = { status: "erro", detalhe: msg.slice(0, 300) };
    return "erro";
  } finally {
    await supabase.rpc("teo_unlock", { p_contact: c.contact_id });
  }
}

const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// Aviso da call pro lead: texto livre com a janela de 24h aberta; fechada, o
// template de utilidade "lembrete_call" ({{1}} nome, {{2}} vendedor, {{3}}
// quando). Sem template configurado, não manda nada.
async function avisarDaCall(
  supabase: SupabaseClient,
  cfg: Config,
  telefone: string,
  aberta: boolean,
  texto: string,
  params: [string, string, string]
): Promise<"texto" | "template" | "sem janela"> {
  if (aberta) {
    await enviarTexto(supabase, telefone, texto);
    return "texto";
  }
  if (!cfg.template_lembrete_id) return "sem janela";
  const r = await unnichat(supabase, "POST", "/meta/templates", {
    phone: telefone,
    templateId: cfg.template_lembrete_id,
    bodyParameters: params.map((text) => ({ type: "text", text })),
  });
  return r.status >= 200 && r.status < 300 ? "template" : "sem janela";
}

// Antes de cada call:
// * véspera, das 18h às 22h30: "amanhã às 15h com o Flávio, me confirma?" (se a
//   pessoa responder, a janela de 24h reabre pro lembrete do dia);
// * no dia, às 8h: quem não escreveu nada nas 24h antes da call recebe o pedido
//   de confirmação com prazo (2h antes da call, no mínimo 1h depois da
//   mensagem); sem resposta até o prazo, o horário é liberado (migração 0145).
//   Os pedidos usam escassez e perda (Fernando, 22/11: "tem muita gente
//   querendo esse horário; se não confirmar, você perde a vez com o
//   especialista; não estamos à disposição sempre");
// * ~90 min antes: lembrete com o link;
// * 10 min antes: a conversa passa pro vendedor no Unnichat, com a ficha;
// * 3 min depois do horário: "Flávio já está na sala te esperando" (sem artigo: serve pra vendedora), com o
//   link, a menos que o lead tenha escrito perto da hora.
// Com a janela fechada, os avisos saem pelo template "lembrete_call". O
// follow-up pós-call é do vendedor.
// Call cancelada pelo banco, fora do Téo (comprador da Imersão, migração 0151):
// o convite do Teams continua de pé, porque o http do Postgres não alcança a
// Microsoft. O cancelamento do convite sai daqui; a Graph avisa o lead e o
// vendedor por e-mail (migração 0152).
async function cancelarConvitesPendentes(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  const { data } = await supabase
    .from("teo_calls")
    .select("id, contact_id, nome, evento_id")
    .eq("status", "cancelada")
    .eq("liberada_motivo", "imersao")
    .is("convite_cancelado_em", null)
    .not("evento_id", "is", null)
    .gte("inicio", new Date().toISOString())
    .limit(10);
  if (!data?.length) return [];
  const g = await graph(supabase, cfg).catch(() => null);
  if (!g?.ok) return [];
  const feitos: string[] = [];
  for (const k of data) {
    const r = await fetch(`${g.base}/${encodeURIComponent(k.evento_id as string)}/cancel`, {
      method: "POST",
      headers: g.auth,
      body: JSON.stringify({
        comment:
          "Como você vai participar da Imersão deste fim de semana, cancelamos esta call: é melhor a gente conversar depois dela. Depois da Imersão a gente remarca pelo WhatsApp.",
      }),
    }).catch(() => null);
    // Falha passageira (rede, 401/403/429, 5xx) tenta de novo na próxima
    // rodada; o resto (202, ou 4xx de evento que já não existe) encerra.
    const tentarDeNovo = !r || r.status >= 500 || [401, 403, 429].includes(r.status);
    if (tentarDeNovo) {
      await log(supabase, "convite do Teams não cancelado (tenta de novo)", { contact_id: k.contact_id, nome: k.nome, status: r?.status ?? null });
      continue;
    }
    await supabase.from("teo_calls").update({ convite_cancelado_em: new Date().toISOString() }).eq("id", k.id);
    await log(supabase, "convite do Teams cancelado (comprador da Imersão)", { contact_id: k.contact_id, nome: k.nome, status: r.status });
    feitos.push(`convite cancelado: ${k.nome ?? k.id}`);
  }
  return feitos;
}

async function cuidarDasCalls(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  const feitos: string[] = [];
  const agora = Date.now();
  feitos.push(...(await cancelarConvitesPendentes(supabase, cfg).catch(() => [] as string[])));
  const { data: calls } = await supabase
    .from("teo_calls")
    .select("id, contact_id, nome, inicio, vendedor, meet_url, lembrete_em, passou_vendedor_em, vespera_em, esperando_em, resumo, email, status, evento_id, reuniao_id, link_enviado_em, confirmacao_em, alerta_silencio_em, liberar_em, liberada_em")
    .in("status", ["marcada", "convite_enviado"])
    .gte("inicio", new Date(agora - 2 * 3600_000).toISOString());
  for (const k of calls ?? []) {
    const t = new Date(k.inicio).getTime();
    if (k.status === "marcada" && t > agora) {
      const ok = await criarConvite(supabase, cfg, k).catch(() => false);
      if (ok) {
        feitos.push(`convite ${k.nome}`);
        continue; // o lembrete pega o link na próxima rodada
      }
    }
    // Gravação automática: liga uma vez por reunião, até 26h antes (e até 5
    // min depois do início). O log guarda o link, então convite reemitido
    // (link novo) liga de novo. A nota leva "(pt-BR)" desde que o idioma passou
    // a ir junto, pra que as reuniões ligadas antes recebam o idioma uma vez.
    if (k.meet_url && t > agora - 5 * 60_000 && t < agora + 26 * 3600_000) {
      const { data: feito } = await supabase
        .from("webhook_log")
        .select("id")
        .eq("source", "teo")
        .eq("note", MARCA_GRAVACAO)
        .eq("body->>meet_url", k.meet_url)
        .limit(1);
      if (!feito?.length) {
        const r = await ligarGravacao(supabase, cfg, k).catch((e) => (e instanceof Error ? e.message : String(e)));
        if (r === "ok") {
          await log(supabase, MARCA_GRAVACAO, { call_id: k.id, nome: k.nome, meet_url: k.meet_url });
        } else if (r !== "sem teams") {
          const { count } = await supabase
            .from("webhook_log")
            .select("id", { count: "exact", head: true })
            .eq("source", "teo")
            .eq("note", "gravação automática falhou")
            .eq("body->>meet_url", k.meet_url);
          // Tenta de novo nas rodadas seguintes, mas registra só as 3 primeiras falhas.
          if ((count ?? 0) < 3) await log(supabase, "gravação automática falhou", { call_id: k.id, nome: k.nome, meet_url: k.meet_url, erro: r });
        }
      }
    }
    const { data: conv } = await supabase
      .from("teo_conversas")
      .select("telefone, nome, ficha")
      .eq("contact_id", k.contact_id)
      .maybeSingle();
    const hora = local(k.inicio).slice(11, 16);
    const vend = k.vendedor ? primeiroNomeVendedor(k.vendedor) : "o especialista";
    const nome = primeiroNome(k.nome ?? conv?.nome ?? null);
    const horaFala = hora.endsWith(":00") ? `${Number(hora.slice(0, 2))}h` : hora.replace(":", "h");
    // Lido uma vez por rodada e só quando algum aviso está pra sair.
    let msgsCache: MsgUnnichat[] | null = null;
    const msgs = async () => (msgsCache ??= await historico(supabase, k.contact_id));
    const janela = async () => {
      const doLead = (await msgs()).filter((m) => m.senderBy === "contact");
      const ult = doLead[doLead.length - 1];
      return Boolean(ult && agora - new Date(ult.date).getTime() < JANELA_MS);
    };
    try {
      // Link logo depois de gerado (convite criado pela rodada, não pelo
      // marcar_call, que já manda o link na confirmação): sai por aqui com a
      // janela de 24h aberta, no horário de iniciativa. Com a janela fechada,
      // o link vai no lembrete e na hora da call.
      if (!k.link_enviado_em && k.meet_url && conv?.telefone && t - agora > 2 * 3600_000 && podeChamar()) {
        const aberta = await janela();
        if (aberta) {
          const diaLink = DIAS_SEMANA[new Date(`${local(k.inicio).slice(0, 10)}T12:00:00-03:00`).getUTCDay()];
          await enviarTexto(
            supabase,
            conv.telefone,
            `Oi, ${nome}! Aqui o link do seu papo de 20 min com ${vend}, ${diaLink} às ${horaFala}: ${k.meet_url}\n\nNa hora é só entrar por ele. Eu te mando de novo antes, pra você não precisar procurar.`
          );
        }
        await supabase.from("teo_calls").update({ link_enviado_em: new Date().toISOString() }).eq("id", k.id);
        await log(supabase, aberta ? "link da call enviado" : "link da call sem janela (vai no lembrete)", {
          contact_id: k.contact_id,
          nome: k.nome,
          hora,
        });
        if (aberta) feitos.push(`link ${k.nome}`);
      }
      // Véspera: a call é amanhã (horário de Brasília) e são 18h–22h30. Se a
      // conversa teve mensagem nas últimas 3h (acabou de marcar ou de falar),
      // não precisa: só registra.
      const diaCall = local(k.inicio).slice(0, 10);
      const amanha = local(new Date(agora + 86400_000).toISOString()).slice(0, 10);
      const h = horaSP();
      if (!k.vespera_em && conv?.telefone && diaCall === amanha && h >= 18 && minutoSP() < INICIATIVA_ATE_MIN) {
        const reais = (await msgs()).filter((m) => m.senderBy !== "platform");
        const ultima = reais[reais.length - 1];
        const recente = ultima && agora - new Date(ultima.date).getTime() < 3 * 3600_000;
        const dia = DIAS_SEMANA[new Date(`${diaCall}T12:00:00-03:00`).getUTCDay()];
        const r = recente
          ? "recente"
          : await avisarDaCall(
              supabase,
              cfg,
              conv.telefone,
              await janela(),
              `Oi, ${nome}! Amanhã (${dia}) às ${horaFala} é o seu papo de 20 min com ${vend}. A agenda dos especialistas está disputada e tem gente querendo esse horário, então me confirma por aqui? Um "sim" já basta, e eu seguro ele pra você.`,
              [nome, vend, `amanhã (${dia}) às ${horaFala}. Tem gente querendo esse horário: me responde com um sim pra eu segurar ele pra você`]
            );
        await supabase.from("teo_calls").update({ vespera_em: new Date().toISOString() }).eq("id", k.id);
        await log(supabase, `véspera ${r}`, { contact_id: k.contact_id, nome: k.nome, hora });
        if (r !== "recente") feitos.push(`véspera ${k.nome}`);
      }
      // Regra das 24h (estudo do Diego; Fernando, 19/11: "vamos aplicar as
      // sugestões"): lead que não mandou nada nas 24h antes da call quase
      // sempre falta (Téo: 3 de 4; Diego: 4 de 5). 1h antes, se seguir calado,
      // o vendedor recebe uma nota pra ligar.
      const calado = async () => {
        const doLead = (await msgs()).filter((m) => m.senderBy === "contact");
        const ult = doLead[doLead.length - 1];
        return !ult || agora - new Date(ult.date).getTime() >= 24 * 3600_000;
      };
      // Escreveu alguma coisa nas 24h antes da call (respondeu a véspera, a
      // confirmação do dia, ou marcou ontem/hoje).
      const respondeu = async () =>
        (await msgs()).some((m) => m.senderBy === "contact" && new Date(m.date).getTime() >= t - 24 * 3600_000);
      const liberar = cfg.liberar_sem_confirmacao !== false;
      // Confirmação do dia (Fernando, 21/11: "confirmação na véspera e no dia;
      // as pessoas que não responderem, eu libero o horário"): às 8h do dia da
      // call, quem não escreveu nada nas 24h antes dela recebe o pedido de
      // confirmação com prazo: 2h antes da call, e no mínimo 1h depois da
      // mensagem (call das 10h: mensagem às 8h, prazo às 9h; das 14h: prazo às
      // 12h). Sem resposta até o prazo, o horário é liberado (abaixo).
      if (
        !k.confirmacao_em &&
        conv?.telefone &&
        diaCall === diaSP(agora) &&
        agora <= t - 90 * 60_000 &&
        podeChamar()
      ) {
        const QUINZE = 15 * 60_000;
        const prazo = Math.min(
          t - 30 * 60_000,
          Math.round(Math.max(t - 2 * 3600_000, agora + 3600_000) / QUINZE) * QUINZE
        );
        const ph = local(new Date(prazo).toISOString()).slice(11, 16);
        const prazoFala = ph.endsWith(":00") ? `${Number(ph.slice(0, 2))}h` : ph.replace(":", "h");
        const saudacao = horaSP() < 12 ? "Bom dia" : "Oi";
        const r = (await respondeu())
          ? "ativo"
          : await avisarDaCall(
              supabase,
              cfg,
              conv.telefone,
              await janela(),
              liberar
                ? `${saudacao}, ${nome}! Hoje às ${horaFala} é o seu papo de 20 min com ${vend}. Tem outras pessoas esperando vaga nesse horário, então preciso da sua confirmação: me responde com um "sim" até as ${prazoFala}? É por vídeo, pelo link do Teams que te mandei. Sem confirmação até lá, infelizmente o horário vai pra próxima pessoa da fila e você perde a vez com o especialista.`
                : `${saudacao}, ${nome}! Hoje às ${horaFala} é o seu papo de 20 min com ${vend}. É por vídeo, pelo link do Teams que te mandei: pelo celular é só tocar no link.`,
              [
                nome,
                vend,
                liberar
                  ? `hoje às ${horaFala}. Tem outras pessoas esperando esse horário: me responde com um sim até as ${prazoFala}, senão ele vai pra próxima pessoa da fila`
                  : `hoje às ${horaFala}`,
              ]
            );
        const avisou = r === "texto" || r === "template";
        await supabase
          .from("teo_calls")
          .update({
            confirmacao_em: new Date().toISOString(),
            ...(liberar && avisou ? { liberar_em: new Date(prazo).toISOString() } : {}),
          })
          .eq("id", k.id);
        await log(supabase, `confirmação do dia ${r}`, {
          contact_id: k.contact_id,
          nome: k.nome,
          hora,
          ...(liberar && avisou ? { prazo: ph } : {}),
        });
        if (r !== "ativo") feitos.push(`confirmação ${k.nome}`);
        if (liberar && avisou) k.liberar_em = new Date(prazo).toISOString();
      }
      // Prazo da confirmação passou sem resposta: libera o horário. Se o
      // vendedor falou com o lead depois do pedido de confirmação, ele está
      // cuidando (pode ter ligado e confirmado): fica com ele, e o alerta de
      // 1h antes avisa se o lead seguir calado.
      if (k.liberar_em && !k.liberada_em && agora >= new Date(k.liberar_em).getTime() && agora < t) {
        const desde = new Date(k.confirmacao_em ?? k.liberar_em).getTime() - 60_000;
        const vendedorCuida = (await msgs()).some((m) => ehDoVendedor(m) && new Date(m.date).getTime() >= desde);
        const ok = !liberar || (await respondeu()) || vendedorCuida;
        if (ok) {
          await supabase.from("teo_calls").update({ liberar_em: null }).eq("id", k.id);
          await log(supabase, liberar && !vendedorCuida ? "confirmou a call" : "liberação não feita (vendedor cuidando ou desligada)", {
            contact_id: k.contact_id,
            nome: k.nome,
            hora,
          });
        } else {
          await liberarCall(supabase, cfg, k as CallParaLiberar, "sem_confirmacao");
          const textoLiberada = `Oi, ${nome}! Como não tive sua confirmação, seu horário de hoje às ${horaFala} com ${vend} foi pra próxima pessoa da fila. A agenda dos especialistas está bem disputada, mas se ainda quiser conversar, me chama aqui que eu vejo se consigo um encaixe pra você.`;
          let aviso = "sem aviso (só o e-mail do cancelamento)";
          if (conv?.telefone && podeChamar()) {
            if (await janela()) {
              await enviarTexto(supabase, conv.telefone, textoLiberada);
              aviso = "texto";
            } else if (cfg.template_liberada_id) {
              const rt = await unnichat(supabase, "POST", "/meta/templates", {
                phone: conv.telefone,
                templateId: cfg.template_liberada_id,
                bodyParameters: [nome, `hoje às ${horaFala}`, vend].map((text) => ({ type: "text", text })),
              });
              aviso = rt.status >= 200 && rt.status < 300 ? "template" : `template falhou (${rt.status})`;
            }
          }
          await log(supabase, "aviso de horário liberado", { contact_id: k.contact_id, nome: k.nome, hora, aviso });
          feitos.push(`liberou ${k.nome}`);
          continue;
        }
      }
      if (!k.alerta_silencio_em && agora >= t - 60 * 60_000 && agora < t - 15 * 60_000) {
        const quieto = await calado();
        await supabase.from("teo_calls").update({ alerta_silencio_em: new Date().toISOString() }).eq("id", k.id);
        if (quieto) {
          await anotar(
            supabase,
            k.contact_id,
            `⚠️ ${nome} não manda nada no WhatsApp há mais de 24h (não respondeu o "Tá de pé?" nem a confirmação de hoje). Nos nossos números, quase sempre vira falta. ${vend}: liga pra ${nome} agora no WhatsApp pra confirmar a call das ${hora}.`
          );
          await log(supabase, "alerta de silêncio", { contact_id: k.contact_id, nome: k.nome, vendedor: k.vendedor, hora });
          feitos.push(`alerta silêncio ${k.nome}`);
        }
      }
      if (!k.lembrete_em && k.meet_url && conv?.telefone && agora >= t - 90 * 60_000 && agora < t - 5 * 60_000) {
        const r = await avisarDaCall(
          supabase,
          cfg,
          conv.telefone,
          await janela(),
          `Oi, ${nome}! Passando pra lembrar: hoje às ${hora} é o seu papo de 20 min com ${vend}. É só entrar por este link na hora: ${k.meet_url}\n\n${APP_TEAMS}`,
          [nome, vend, `hoje às ${horaFala}`]
        );
        await supabase.from("teo_calls").update({ lembrete_em: new Date().toISOString() }).eq("id", k.id);
        await log(supabase, r === "sem janela" ? "lembrete sem janela" : `lembrete enviado (${r})`, {
          contact_id: k.contact_id,
          nome: k.nome,
          hora,
        });
        feitos.push(`lembrete ${k.nome}`);
      }
      // 3 min depois do horário (até 15 min): "já está na sala te esperando".
      // Se o lead escreveu desde 10 min antes da call, ele está por perto e o
      // vendedor já está falando com ele: não manda.
      if (!k.esperando_em && k.meet_url && conv?.telefone && agora >= t + 3 * 60_000 && agora < t + 15 * 60_000) {
        const escreveu = (await msgs()).some(
          (m) => m.senderBy === "contact" && new Date(m.date).getTime() >= t - 10 * 60_000
        );
        // O vendedor falou com o lead nas 3h antes da call (remarcou, mandou
        // outro link, combinou outra coisa): ele está cuidando, não manda.
        // Em 13/11 o Breno tinha remarcado a Gabriela e o Téo mandou mesmo assim.
        const vendedorFalou = (await msgs()).some(
          (m) => ehDoVendedor(m) && new Date(m.date).getTime() >= t - 3 * 3600_000
        );
        // Já oferece remarcar pra mais tarde no mesmo dia (estudo do Diego: ele
        // remarcava na hora pro mesmo dia e a call acontecia), com 2 horários
        // livres de hoje do mesmo vendedor.
        let maisTarde = "";
        if (!escreveu && !vendedorFalou) {
          const hoje = (await horariosLivres(supabase, cfg, k.vendedor, k.contact_id).catch(() => []))
            .filter((l) => l.horario.slice(0, 10) === diaCall)
            .slice(0, 2)
            .map((l) => {
              const hh = l.horario.slice(11, 16);
              return hh.endsWith(":00") ? `${Number(hh.slice(0, 2))}h` : hh.replace(":", "h");
            });
          if (hoje.length) {
            maisTarde = `\n\nSe não der pra entrar agora, sem problema: me fala que eu remarco pra hoje mais tarde, às ${hoje.join(" ou às ")}.`;
          }
        }
        const r = escreveu
          ? "lead por perto"
          : vendedorFalou
            ? "vendedor falou com o lead"
            : await avisarDaCall(
                supabase,
                cfg,
                conv.telefone,
                await janela(),
                `Oi, ${nome}! Chegou a hora do seu papo com ${vend}. Se ainda não entrou, é por este link: ${k.meet_url}\n\n${APP_TEAMS}${maisTarde}`,
                [nome, vend, `começou agora`]
              );
        await supabase.from("teo_calls").update({ esperando_em: new Date().toISOString() }).eq("id", k.id);
        await log(supabase, `te esperando ${r}`, { contact_id: k.contact_id, nome: k.nome, hora });
        if (r !== "lead por perto" && r !== "vendedor falou com o lead") feitos.push(`te esperando ${k.nome}`);
      }
      if (!k.passou_vendedor_em && agora >= t - 10 * 60_000) {
        const v = (cfg.vendedores ?? []).find((x) => x.nome === k.vendedor);
        if (v) await unnichat(supabase, "POST", `/contact/${k.contact_id}/assign`, { attendantId: v.atendente_id });
        await anotar(
          supabase,
          k.contact_id,
          `📞 Call agora às ${hora} com ${k.vendedor ?? "o especialista"} (marcada pelo Téo). 🎥 Ao entrar na sala do Teams, confira se está gravando; se não estiver, clique em Gravar e transcrever. 📝 Se a call não for pela sala do Teams, deixe aqui uma nota começando com #call e o que rolou (ou #faltou, se o lead não apareceu): sem gravação e sem essa nota, a call conta como falta no Painel Calls. 📲 Se o lead não entrar em 3 min, chama ele no WhatsApp pra entrar na sala. A call é sempre por vídeo no Teams, nunca por ligação no WhatsApp. Depois da call, o follow-up é seu: proposta e link logo em seguida.\n${k.resumo ?? ""}${conv?.ficha ? `\n\nFicha:\n${conv.ficha}` : ""}`
        );
        await supabase
          .from("teo_conversas")
          .update({ estado: "humano", motivo_humano: "call", atualizado_em: new Date().toISOString() })
          .eq("contact_id", k.contact_id);
        await supabase.from("teo_calls").update({ passou_vendedor_em: new Date().toISOString() }).eq("id", k.id);
        await log(supabase, "passou pro vendedor", { contact_id: k.contact_id, nome: k.nome, vendedor: k.vendedor, hora });
        feitos.push(`vendedor ${k.nome}`);
      }
      // Passou pro vendedor, mas o lead escreveu perto da hora (pedindo pra
      // remarcar, sem conseguir entrar…) e o vendedor não respondeu em 5 min:
      // o Téo retoma a conversa em vez de deixar o lead sem resposta. Só até
      // 30 min depois do horário (era 15; com o "remarco pra hoje mais tarde"
      // do te esperando, a resposta dela chega depois); dali em diante a
      // conversa é do vendedor.
      if (k.passou_vendedor_em && agora < t + 30 * 60_000) {
        const desde = new Date(k.passou_vendedor_em).getTime();
        const depois = (await msgs()).filter((m) => new Date(m.date).getTime() > desde);
        const doLead = depois.filter((m) => m.senderBy === "contact");
        const ultLead = doLead[doLead.length - 1];
        // "Não consigo entrar" (link, app, sala) não espera os 5 min: o Téo
        // responde na hora com o link e o passo a passo, e avisa o vendedor.
        const naoEntra = Boolean(ultLead && NAO_CONSIGO_ENTRAR_RE.test(ultLead.message ?? ""));
        const espera = naoEntra ? 0 : 5 * 60_000;
        if (ultLead && !depois.some(ehDoVendedor) && agora - new Date(ultLead.date).getTime() >= espera) {
          const { data: retomou } = await supabase
            .from("teo_conversas")
            .update({ estado: "em_conversa", motivo_humano: null, proxima_checagem: null, atualizado_em: new Date().toISOString() })
            .eq("contact_id", k.contact_id)
            .eq("estado", "humano")
            .eq("motivo_humano", "call")
            .select("contact_id");
          if (retomou?.length) {
            if (naoEntra && k.meet_url) {
              await anotar(
                supabase,
                k.contact_id,
                `⚠️ ${nome} disse que não consegue entrar na call. O Téo mandou o link da sala e o passo a passo (app no celular, navegador no computador). ${vend}: entre por ESTE link, que é o mesmo do lead: ${k.meet_url}`
              );
            }
            await log(supabase, naoEntra ? "téo retomou antes da call (não consegue entrar)" : "téo retomou antes da call", {
              contact_id: k.contact_id,
              nome: k.nome,
              hora,
            });
            feitos.push(`retomou ${k.nome}`);
          }
        }
      }
    } catch (e) {
      await log(supabase, "erro na call", { contact_id: k.contact_id, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  return feitos;
}

// Black: passa a conversa pro vendedor do lead (ou pro que recebeu menos
// conversas da Black hoje), atribui no Unnichat e deixa a nota. Se ele não
// digitar nada em 10 min, cuidarDaBlack devolve pro Téo.
async function passarNaBlack(
  supabase: SupabaseClient,
  cfg: Config,
  c: Conversa,
  especialista: string | null,
  resumo: string,
  ficha: string | null
): Promise<void> {
  const time = cfg.vendedores ?? [];
  let v = time.find((x) => x.nome === especialista) ?? null;
  if (!v && time.length) {
    const hojeSP = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const { data: hoje } = await supabase
      .from("teo_conversas")
      .select("black_vendedor")
      .gte("black_passou_em", `${hojeSP}T03:00:00Z`);
    const carga = new Map<string, number>();
    for (const r of hoje ?? []) if (r.black_vendedor) carga.set(r.black_vendedor, (carga.get(r.black_vendedor) ?? 0) + 1);
    v = [...time].sort((a, b) => (carga.get(a.nome) ?? 0) - (carga.get(b.nome) ?? 0))[0];
  }
  if (v?.atendente_id) await unnichat(supabase, "POST", `/contact/${c.contact_id}/assign`, { attendantId: v.atendente_id });
  await anotar(
    supabase,
    c.contact_id,
    `🔥 BLACK — ${v ? primeiroNomeVendedor(v.nome) : "time"}, responda agora por aqui. Se você não responder em 10 min (agora ou sempre que o lead escrever de novo), o Téo assume e segue a venda.\nDúvida: ${resumo}${ficha ? `\n\nFicha:\n${ficha}` : ""}`
  );
  await supabase
    .from("teo_conversas")
    .update({ black_passou_em: new Date().toISOString(), black_vendedor: v?.nome ?? null, black_retomou_em: null })
    .eq("contact_id", c.contact_id);
  await log(supabase, "black: passou pro vendedor", { contact_id: c.contact_id, nome: c.nome, vendedor: v?.nome ?? null, resumo });
}

// Black: conversa passada pro vendedor há 10 min sem nenhuma mensagem digitada
// por ele volta pro Téo, que responde a dúvida.
async function cuidarDaBlack(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  if (!blackAtiva(cfg)) return [];
  const feitos: string[] = [];
  // Quem pediu especialista fora do plantão (madrugada) ficou só com a nota:
  // quando o plantão abre, vai pro vendedor como uma passagem normal da Black
  // (com os 10 min de espera).
  if (plantaoBlack()) {
    const { data: noturnos } = await supabase
      .from("teo_conversas")
      .select("contact_id, nome, ficha, black_vendedor")
      .eq("estado", "humano")
      .eq("ativo", true)
      .in("motivo_humano", ["black", "pediu_humano", "preco", "comprar"])
      .is("black_passou_em", null)
      .gte("atualizado_em", new Date(Date.now() - 16 * 3600_000).toISOString());
    for (const n of noturnos ?? []) {
      const { data: ult } = await supabase
        .from("webhook_log")
        .select("body, created_at")
        .eq("source", "teo")
        .eq("note", "passou pro time")
        .eq("body->>contact_id", n.contact_id)
        .gte("created_at", new Date(Date.now() - 16 * 3600_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      // Só quem passou fora do plantão (23h–9h); de dia já passou na hora.
      const quando = ult?.created_at ? new Date(new Date(ult.created_at).getTime() - 3 * 3600_000).getUTCHours() : null;
      if (quando === null || (quando >= 9 && quando < 23)) continue;
      const resumo =
        ((ult?.body as { humano?: { resumo?: string } } | null)?.humano?.resumo ?? "") ||
        "Pediu um especialista fora do plantão. Leia a conversa.";
      // Mesmo critério da passagem de dia: o vendedor da primeira call ou,
      // sem call, quem do time já conversou com o lead (senão o aluno de um
      // vendedor caía no rodízio e ia pra outro); por último, quem já recebeu
      // o lead numa passagem da Black (passarNaBlack confere se está no time).
      const especialista =
        (await vendedorDoLead(supabase, cfg, n.contact_id)) ??
        especialistaDaConversa(await historico(supabase, n.contact_id).catch(() => []), cfg) ??
        ((n.black_vendedor as string | null) ?? null);
      await passarNaBlack(
        supabase,
        cfg,
        { contact_id: n.contact_id, nome: n.nome } as Conversa,
        especialista,
        `(da madrugada) ${resumo}`,
        (n.ficha as string | null) ?? null
      );
      feitos.push(`black noturno ${n.nome}`);
    }
    // Fim de semana o Téo seguiu com a conversa e só anotou o que é do time
    // (log "passou pro time" com fds): segunda, com o plantão aberto, vai pro
    // vendedor como uma passagem normal da Black (com os 10 min de espera).
    // Uma vez só: depois da passagem, black_passou_em fica depois do log.
    if (new Date(Date.now() - 3 * 3600_000).getUTCDay() === 1) {
      const { data: doFds } = await supabase
        .from("webhook_log")
        .select("body, created_at")
        .eq("source", "teo")
        .eq("note", "passou pro time")
        .eq("body->>fds", "true")
        .gte("created_at", new Date(Date.now() - 72 * 3600_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(200);
      const vistos = new Set<string>();
      for (const l of doFds ?? []) {
        const b = l.body as { contact_id?: string; humano?: { motivo?: string; resumo?: string } } | null;
        const cid = b?.contact_id;
        if (!cid || vistos.has(cid)) continue;
        vistos.add(cid);
        const { data: conv } = await supabase
          .from("teo_conversas")
          .select("contact_id, nome, ficha, estado, ativo, black_passou_em, black_vendedor")
          .eq("contact_id", cid)
          .maybeSingle();
        if (!conv || !conv.ativo || conv.estado !== "em_conversa") continue;
        if (conv.black_passou_em && new Date(conv.black_passou_em as string).getTime() >= new Date(l.created_at).getTime()) continue;
        const especialista =
          (await vendedorDoLead(supabase, cfg, cid)) ??
          especialistaDaConversa(await historico(supabase, cid).catch(() => []), cfg) ??
          ((conv.black_vendedor as string | null) ?? null);
        await supabase
          .from("teo_conversas")
          .update({
            estado: "humano",
            motivo_humano: b?.humano?.motivo ?? "black",
            proxima_checagem: null,
            atualizado_em: new Date().toISOString(),
          })
          .eq("contact_id", cid);
        await passarNaBlack(
          supabase,
          cfg,
          { contact_id: cid, nome: conv.nome } as Conversa,
          especialista,
          `(do fim de semana; o Téo seguiu com a conversa, leia o que ele já respondeu) ${b?.humano?.resumo ?? ""}`.trim(),
          (conv.ficha as string | null) ?? null
        );
        feitos.push(`black fim de semana ${conv.nome}`);
      }
    }
  }
  const { data: paradas } = await supabase
    .from("teo_conversas")
    .select("contact_id, nome, black_passou_em, black_vendedor")
    .eq("estado", "humano")
    .eq("ativo", true)
    .is("black_retomou_em", null)
    .neq("motivo_humano", "vendedor")
    .not("black_passou_em", "is", null)
    .lte("black_passou_em", new Date(Date.now() - ESPERA_BLACK_MS).toISOString())
    .gte("black_passou_em", new Date(Date.now() - 6 * 3600_000).toISOString());
  for (const p of paradas ?? []) {
    const desde = new Date(p.black_passou_em as string).getTime();
    const msgs = await historico(supabase, p.contact_id).catch(() => null);
    if (!msgs) continue;
    if (msgs.some((m) => ehDoVendedor(m) && new Date(m.date).getTime() > desde)) {
      // O vendedor respondeu: a conversa é dele; não volta mais pro Téo nem é
      // passada de novo (black_passou_em fica, motivo vira "vendedor").
      await supabase.from("teo_conversas").update({ motivo_humano: "vendedor" }).eq("contact_id", p.contact_id);
      continue;
    }
    // O Téo já retomou desde a última mensagem do lead e passou de novo (algo
    // que só o time faz, ex.: gerar o link de renovação): não retoma outra vez.
    // Sem isso o lead recebia a mesma resposta a cada 10 min (Fernando Luiz,
    // 11/11). Se o lead escrever de novo, a retomada volta a valer.
    const doLeadParada = msgs.filter((m) => m.senderBy === "contact");
    if (soAgradecimentoOuDespedida(doLeadParada[doLeadParada.length - 1]?.message)) continue;
    const ultimaDoLead = Math.max(0, ...doLeadParada.map((m) => new Date(m.date).getTime()));
    const { count: jaRetomou } = await supabase
      .from("webhook_log")
      .select("id", { count: "exact", head: true })
      .eq("source", "teo")
      .like("note", "black: téo retomou%")
      .eq("body->>contact_id", p.contact_id)
      .gt("created_at", new Date(ultimaDoLead).toISOString());
    if (jaRetomou) {
      await supabase
        .from("teo_conversas")
        .update({ motivo_humano: "vendedor", atualizado_em: new Date().toISOString() })
        .eq("contact_id", p.contact_id);
      await log(supabase, "black: não retomou de novo (lead não escreveu desde a última retomada)", {
        contact_id: p.contact_id,
        nome: p.nome,
        vendedor: p.black_vendedor,
      });
      continue;
    }
    await supabase
      .from("teo_conversas")
      .update({
        estado: "em_conversa",
        motivo_humano: null,
        black_retomou_em: new Date().toISOString(),
        proxima_checagem: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq("contact_id", p.contact_id);
    if (cfg.atendente_id) await unnichat(supabase, "POST", `/contact/${p.contact_id}/assign`, { attendantId: cfg.atendente_id });
    await log(supabase, "black: téo retomou (vendedor não respondeu em 10 min)", { contact_id: p.contact_id, nome: p.nome, vendedor: p.black_vendedor });
    feitos.push(`black retomou ${p.nome}`);
  }
  // Desligado desde 17/12 (Gusta: "o Téo está se intrometendo nas
  // negociações"): conversa que o vendedor já pegou não volta pro Téo porque o
  // lead ficou 10 min sem resposta. Religa sem deploy com
  // teo_config.retomar_vendedor_parado = true.
  if ((cfg as unknown as { retomar_vendedor_parado?: boolean }).retomar_vendedor_parado === true)
    feitos.push(...(await retomarVendedorParado(supabase, cfg)));
  return feitos;
}

// Mensagem do lead que só agradece ou se despede ("obrigada pela atenção",
// "valeu", "até amanhã"): não é motivo pro Téo entrar no lugar do vendedor
// (Fernando, 18/11: Taymison agradeceu o Breno e o Téo respondeu a despedida).
const SO_FECHA =
  /\b(obrigad[oa]s?|obg|brigad[oa]|agradec\w*|grat[oa]|valeu|vlw|tchau|ate|abracos?|bjs?|beijos?|boa (noite|tarde)|bom dia|igualmente|combinado|beleza|blz|perfeito|show|top|joia|ok|okay|certo|entendi|ta bom|tudo bem)\b/;
const TEM_PEDIDO =
  /\?|\b(quero|queria|comprar|link|pix|cartao|boleto|valor|preco|quanto|parcela|como|quando|onde|qual|duvida|mas|porem|so que|me (manda|envia|passa)|pode me)\b/;

function soAgradecimentoOuDespedida(texto: string | null | undefined): boolean {
  const t = (texto ?? "").trim();
  if (!t || t.length > 140) return false;
  // Sem acento (o \b do JS não vê "ã" como letra) e em minúsculas.
  const n = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Só emoji/pontuação (👍, 🙏): também fecha.
  if (!/[a-z0-9]/.test(n)) return true;
  return SO_FECHA.test(n) && !TEM_PEDIDO.test(n);
}

// Black: o vendedor já tinha respondido (a conversa ficou com ele, motivo
// "vendedor"), mas o lead escreveu de novo e ninguém respondeu em 10 min. O
// Téo assume e segue a venda. Só olha quem escreveu nas últimas 6h (pelos
// eventos do webhook), pra não ler o histórico de todo mundo a cada minuto, e
// não entra em conversa com call acontecendo.
async function retomarVendedorParado(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  const agora = Date.now();
  const { data: eventos } = await supabase
    .from("webhook_log")
    .select("contato:body->contact->>id")
    .eq("source", "unnichat")
    .gte("created_at", new Date(agora - 6 * 3600_000).toISOString())
    .lte("created_at", new Date(agora - ESPERA_BLACK_MS).toISOString())
    .limit(3000);
  const ids = [
    ...new Set(((eventos ?? []) as { contato: string | null }[]).map((e) => e.contato).filter((x): x is string => Boolean(x))),
  ];
  if (!ids.length) return [];
  const { data: comVendedor } = await supabase
    .from("teo_conversas")
    .select("contact_id, nome, black_vendedor, black_retomou_em")
    .eq("estado", "humano")
    .eq("ativo", true)
    .eq("motivo_humano", "vendedor")
    .not("black_passou_em", "is", null)
    .in("contact_id", ids.slice(0, 500));
  const feitos: string[] = [];
  for (const p of comVendedor ?? []) {
    const { count: emCall } = await supabase
      .from("teo_calls")
      .select("id", { count: "exact", head: true })
      .eq("contact_id", p.contact_id)
      .neq("status", "cancelada")
      .gte("inicio", new Date(agora - 90 * 60_000).toISOString())
      .lte("inicio", new Date(agora + 20 * 60_000).toISOString());
    if (emCall) continue;
    const msgs = await historico(supabase, p.contact_id).catch(() => null);
    if (!msgs) continue;
    const ultimaDoLead = [...msgs].reverse().find((m) => m.senderBy === "contact");
    if (!ultimaDoLead) continue;
    const t = new Date(ultimaDoLead.date).getTime();
    if (agora - t < ESPERA_BLACK_MS || agora - t > 6 * 3600_000) continue;
    if (soAgradecimentoOuDespedida(ultimaDoLead.message)) continue;
    // Já retomou por esta mensagem (e devolveu): só volta se o lead escrever de novo.
    if (p.black_retomou_em && new Date(p.black_retomou_em as string).getTime() >= t) continue;
    const respondida = msgs.some(
      (m) =>
        new Date(m.date).getTime() > t &&
        (ehDoVendedor(m) || (m.senderBy === "user" && m.origin === "unniApi" && TIPOS_DO_VENDEDOR.has(m.type)))
    );
    if (respondida) continue;
    const { data: pegou } = await supabase
      .from("teo_conversas")
      .update({
        estado: "em_conversa",
        motivo_humano: null,
        black_retomou_em: new Date().toISOString(),
        proxima_checagem: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq("contact_id", p.contact_id)
      .eq("estado", "humano")
      .eq("motivo_humano", "vendedor")
      .select("contact_id");
    if (!pegou?.length) continue;
    if (cfg.atendente_id) await unnichat(supabase, "POST", `/contact/${p.contact_id}/assign`, { attendantId: cfg.atendente_id });
    await log(supabase, "black: téo retomou (vendedor parou de responder)", {
      contact_id: p.contact_id,
      nome: p.nome,
      vendedor: p.black_vendedor,
      lead_escreveu_em: ultimaDoLead.date,
    });
    feitos.push(`black retomou (vendedor parado) ${p.nome}`);
  }
  return feitos;
}

// ---------- vácuo do vendedor (Gusta, 08/12 10h00) ----------
// "Em tese quando passa pro vendedor e ele não responde, o Téo tem que
// responder." Conversa com o vendedor (humano/vendedor) em que a última
// mensagem é do lead e ninguém respondeu em 30 min úteis (seg-sex 9h-19h, fora
// disso conta a partir das 9h do próximo dia útil): o Téo lê a conversa toda e
// resolve o que der sem passar por cima do vendedor (marca/remarca a call com
// o MESMO vendedor, responde dúvida simples; preço e negociação ficam com o
// vendedor), deixa nota pra ele e a conversa continua com o vendedor. Caso
// Matheus Coutinho: pediu 12h às 17h56 de 07/12 e ninguém respondeu até 10h.
// Chave em teo_config.vacuo_vendedor (migração 0184): desligado | teste | ligado.

const VACUO_ESPERA_MIN = 30;
const VACUO_REPETE_MIN = 120; // no máximo 1x a cada 2h úteis por lead
const VACUO_POR_RODADA = 4;
const VACUO_OLHA_HORAS = 120; // cobre fim de semana e feriado emendado
const PRECO_RE = /(R\$\s?\d|\b\d{1,2}\s?x\s?(de\s)?R?\$?\s?\d|\b\d{1,3}(\.\d{3})+(,\d{2})?\b|\bcupom\b|\bdesconto de\b)/i;

// Feriados nacionais (sem expediente do time).
const FERIADOS = new Set([
  "2026-12-25", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-04-21", "2027-05-01",
  "2027-05-27", "2027-09-07", "2027-10-12", "2027-11-02", "2027-11-15", "2027-11-20", "2027-12-25",
]);
const SP_MS = 3 * 3600_000; // Brasília, UTC-3 fixo (sem horário de verão)

function diaUtilSP(ms: number): boolean {
  const d = new Date(ms - SP_MS);
  const dow = d.getUTCDay();
  return dow >= 1 && dow <= 5 && !FERIADOS.has(d.toISOString().slice(0, 10));
}

/** Minutos de expediente (seg-sex 9h-19h, Brasília) entre dois instantes. */
function minutosUteis(de: number, ate: number): number {
  if (ate <= de) return 0;
  let total = 0;
  // Meia-noite de Brasília do dia de "de".
  let dia = Math.floor((de - SP_MS) / 86400_000) * 86400_000 + SP_MS;
  while (dia < ate) {
    if (diaUtilSP(dia + 12 * 3600_000)) {
      const ini = Math.max(de, dia + 9 * 3600_000);
      const fim = Math.min(ate, dia + 19 * 3600_000);
      if (fim > ini) total += (fim - ini) / 60_000;
    }
    dia += 86400_000;
  }
  return Math.floor(total);
}

function expedienteAgora(ms = Date.now()): boolean {
  const h = (((ms - SP_MS) % 86400_000) + 86400_000) % 86400_000 / 3600_000;
  return diaUtilSP(ms) && h >= 9 && h < 19;
}

function instrucaoVacuo(v: { vendedor: string | null; esperaMin: number }): string {
  const nome = v.vendedor ? primeiroNomeVendedor(v.vendedor) : null;
  const quem = nome ?? "o especialista";
  return [
    `[Instrução interna, o lead não vê: esta conversa está com ${nome ? `o especialista ${nome}` : "um especialista do time"}, mas o lead escreveu e está sem resposta há ${v.esperaMin} min de horário comercial. Você cobre essa resposta agora SEM passar por cima de ${quem}.`,
    `Leia a conversa toda, inclusive o que ${quem} já falou, e responda só o que o lead deixou pendente, curto e no seu jeito de sempre.`,
    `1) Se o lead pediu, aceitou ou quer mudar um horário de call: marque com marcar_call num dos horários livres (todos são com ${quem}; a call nova substitui a antiga) e confirme com o link. Se o horário pedido não estiver livre, ofereça os livres.`,
    "2) Dúvida simples (como funciona a call, link, acesso, horário, o que é o curso): responda.",
    `3) Preço, valor, parcela, desconto, cupom, condição, pagamento ou negociação: NÃO fale nenhum valor nem prometa nada; diga só que ${quem} já responde sobre isso.`,
    `Não contradiga nem refaça o que ${quem} combinou, não ofereça nada diferente, não chame passar_para_humano (a conversa já é dele) e não diga que ele sumiu nem peça desculpa por ele. Se quiser deixar um recado pra ${quem}, use avisar_vendedor.`,
    "Se não houver nada a responder (o lead só agradeceu ou se despediu), devolva a resposta vazia.]",
  ].join(" ");
}

interface CandidatoVacuo {
  contact_id: string;
  nome: string | null;
  black_vendedor: string | null;
}

async function cobrirVacuoDoVendedor(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  const vc = cfg.vacuo_vendedor ?? null;
  const modo = vc?.modo ?? "desligado";
  if (modo !== "teste" && modo !== "ligado") return [];
  const agora = Date.now();
  if (!expedienteAgora(agora)) return [];
  const esperaMin = Math.max(1, Number(vc?.espera_min) || VACUO_ESPERA_MIN);
  const teste = modo === "teste";

  // Candidatos: no teste, só os contatos da lista; ligado, quem teve evento do
  // Unnichat nos últimos dias (não lê o histórico de todo mundo a cada minuto).
  let ids: string[];
  if (teste) {
    ids = (vc?.contatos ?? []).filter(Boolean);
  } else {
    const { data: eventos } = await supabase
      .from("webhook_log")
      .select("contato:body->contact->>id")
      .eq("source", "unnichat")
      .gte("created_at", new Date(agora - VACUO_OLHA_HORAS * 3600_000).toISOString())
      .limit(8000);
    ids = [
      ...new Set(((eventos ?? []) as { contato: string | null }[]).map((e) => e.contato).filter((x): x is string => Boolean(x))),
    ];
  }
  if (!ids.length) return [];
  const candidatos: CandidatoVacuo[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase
      .from("teo_conversas")
      .select("contact_id, nome, black_vendedor")
      .eq("estado", "humano")
      .eq("ativo", true)
      .eq("motivo_humano", "vendedor")
      .in("contact_id", ids.slice(i, i + 200));
    candidatos.push(...((data ?? []) as CandidatoVacuo[]));
  }
  const feitos: string[] = [];
  let agiu = 0;
  for (const p of candidatos) {
    if (agiu >= VACUO_POR_RODADA) break;
    const msgs = await historico(supabase, p.contact_id).catch(() => null);
    if (!msgs) continue;
    const reais = msgs.filter((m) => m.senderBy !== "platform" && m.type !== "note");
    const ultima = reais[reais.length - 1];
    if (!ultima || ultima.senderBy !== "contact") continue; // já respondido (vendedor, Téo ou painel)
    const t = new Date(ultima.date).getTime();
    const espera = minutosUteis(t, agora);
    if (espera < esperaMin) continue;
    if (soAgradecimentoOuDespedida(ultima.message)) continue;
    // Já cuidou desta mensagem, ou respondeu este lead há menos de 2h úteis.
    const { data: antes } = await supabase
      .from("webhook_log")
      .select("created_at, msg_id:body->>msg_id, status:body->>status")
      .eq("source", "teo")
      .eq("note", "vácuo do vendedor")
      .eq("body->>contact_id", p.contact_id)
      .order("created_at", { ascending: false })
      .limit(10);
    const hist = (antes ?? []) as { created_at: string; msg_id: string | null; status: string | null }[];
    const desta = hist.filter((h) => h.msg_id === ultima.id);
    if (desta.some((h) => h.status !== "travada" && h.status !== "erro")) continue;
    if (desta.filter((h) => h.status === "erro").length >= 3) continue;
    const ultimaResposta = hist.find((h) => h.status === "respondido");
    if (ultimaResposta && minutosUteis(new Date(ultimaResposta.created_at).getTime(), agora) < VACUO_REPETE_MIN) continue;
    // Call acontecendo agora: o vendedor está com ele.
    const { count: emCall } = await supabase
      .from("teo_calls")
      .select("id", { count: "exact", head: true })
      .eq("contact_id", p.contact_id)
      .neq("status", "cancelada")
      .gte("inicio", new Date(agora - 90 * 60_000).toISOString())
      .lte("inicio", new Date(agora + 20 * 60_000).toISOString());
    if (emCall) continue;
    // Quem é o vendedor: o atendente no Unnichat, a call dele, quem falou na conversa ou a passagem da Black.
    const time = cfg.vendedores ?? [];
    const r = await unnichat(supabase, "GET", `/contact/${p.contact_id}/assign`).catch(() => null);
    const dono = (r?.body as { data?: { id?: string } | null } | null)?.data ?? null;
    const peloAtendente = dono?.id ? time.find((v) => v.atendente_id === dono.id)?.nome ?? null : null;
    const vendedor =
      peloAtendente ??
      (await vendedorDoLead(supabase, cfg, p.contact_id).catch(() => null)) ??
      especialistaDaConversa(msgs, cfg) ??
      (p.black_vendedor && time.some((v) => v.nome === p.black_vendedor) ? p.black_vendedor : null);
    const base = {
      contact_id: p.contact_id,
      nome: p.nome,
      vendedor,
      msg_id: ultima.id,
      lead_escreveu_em: ultima.date,
      recebida: (ultima.message ?? "").slice(0, 300),
      minutos_uteis: espera,
      teste,
    };
    // Janela de 24 h fechada: texto livre não sai; só registra (o vigia de vácuo cobra o time).
    if (agora - t >= JANELA_MS) {
      await log(supabase, "vácuo do vendedor", { ...base, status: "fora_janela", detalhe: "janela de 24 h fechada: não respondeu" });
      feitos.push(`vácuo ${p.nome}: janela fechada`);
      continue;
    }
    const { data: conv } = await supabase.from("teo_conversas").select(CAMPOS_CONVERSA).eq("contact_id", p.contact_id).maybeSingle();
    if (!conv) continue;
    agiu++;
    const pedido: PedidoDaNota = {
      id: `vacuo-${ultima.id}`,
      texto: "vácuo do vendedor",
      autor: "Téo",
      vacuo: { vendedor, esperaMin: espera },
    };
    const res = await tratar(supabase, conv as unknown as Conversa, cfg, pedido);
    const s = pedido.saida;
    await log(supabase, "vácuo do vendedor", {
      ...base,
      status: s?.status ?? (res === "travada" ? "travada" : "erro"),
      detalhe: (s?.detalhe ?? res).slice(0, 500),
      enviadas: s?.resposta ?? null,
    });
    feitos.push(`vácuo ${p.nome}: ${s?.status ?? res}`);
  }
  return feitos;
}

// ---------- transferência pro Téo no Unnichat ----------
// Gusta, 11/12 16h49 ("se transferiu pro teo tem um motivo né"; caso Viviane):
// o vendedor transfere a conversa pro Téo no Unnichat e escreve ali o que quer
// (nota interna ou mensagem). O Téo assume e age pela nota.
// Como detecta: a API do Unnichat registra a transferência só como aviso da
// plataforma "A conversa foi transferida por <quem transferiu>", sem dizer pra
// quem. O destino vem do atendente atual (GET /contact/<id>/assign): só conta
// se for o Téo (teo_config.atendente_id). Transferência pra outro vendedor
// deixa o atendente = esse vendedor e não aciona nada.
// Candidatos: conversas "humano" cujo lead escreveu nas últimas 24 h (eventos
// do webhook) ou com call de ontem a amanhã, sem ler o histórico de todo mundo:
// o histórico só é lido quando o atendente atual é o Téo.
const TRANSFERIDA_POR = /^\s*A conversa foi transferida por (.+?)\s*\.?\s*$/i;
const TRANSF_OLHA_MS = 24 * 3600_000;
const TRANSF_NOTA_MS = 2 * 60_000;
const TRANSF_POR_RODADA = 60;
const SO_EMOJI_NO_COMECO = new RegExp("^\\s*\\p{Extended_Pictographic}", "u");

async function assumirTransferencias(supabase: SupabaseClient, cfg: Config): Promise<string[]> {
  if (!cfg.atendente_id) return [];
  const agora = Date.now();
  const desde = new Date(agora - TRANSF_OLHA_MS).toISOString();
  const { data: eventos } = await supabase
    .from("webhook_log")
    .select("contato:body->contact->>id")
    .eq("source", "unnichat")
    .gte("created_at", desde)
    .limit(8000);
  const { data: callsPerto } = await supabase
    .from("teo_calls")
    .select("contact_id")
    .gte("inicio", desde)
    .lte("inicio", new Date(agora + TRANSF_OLHA_MS).toISOString());
  const ids = [
    ...new Set(
      [
        ...((eventos ?? []) as { contato: string | null }[]).map((e) => e.contato),
        ...((callsPerto ?? []) as { contact_id: string | null }[]).map((c) => c.contact_id),
      ].filter((x): x is string => Boolean(x))
    ),
  ];
  if (!ids.length) return [];
  const candidatos: Pick<Conversa, "contact_id" | "nome" | "telefone" | "transferido_teo_em">[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase
      .from("teo_conversas")
      .select("contact_id, nome, telefone, transferido_teo_em")
      .eq("estado", "humano")
      .eq("ativo", true)
      .in("contact_id", ids.slice(i, i + 200));
    candidatos.push(...((data ?? []) as typeof candidatos));
  }
  const feitos: string[] = [];
  for (const p of candidatos.slice(0, TRANSF_POR_RODADA)) {
    const r = await unnichat(supabase, "GET", `/contact/${p.contact_id}/assign`).catch(() => null);
    const dono = (r?.body as { data?: { id?: string; name?: string } | null } | null)?.data ?? null;
    if (r?.status !== 200 || dono?.id !== cfg.atendente_id) continue;
    const msgs = await historico(supabase, p.contact_id).catch(() => null);
    if (!msgs) continue;
    const transf = [...msgs]
      .reverse()
      .find((m) => m.senderBy === "platform" && TRANSFERIDA_POR.test(m.message ?? ""));
    if (!transf) continue;
    const t = new Date(transf.date).getTime();
    if (agora - t > TRANSF_OLHA_MS) continue;
    if (p.transferido_teo_em && t <= new Date(p.transferido_teo_em).getTime()) continue;
    const quem = (TRANSFERIDA_POR.exec(transf.message ?? "")?.[1] ?? "").trim();
    if (!quem) continue;
    // Quem transferiu logado na conta do próprio Téo (a do Fernando) é a equipe.
    const pelaContaDoTeo = Boolean(dono?.name && semAcento(quem) === semAcento(dono.name));
    // O Téo já escreveu depois da transferência: já foi tratada.
    if (msgs.some((m) => m.senderBy === "user" && m.origin === "unniApi" && m.type !== "note" && new Date(m.date).getTime() > t))
      continue;
    const time = cfg.vendedores ?? [];
    const vendedor = pelaContaDoTeo
      ? "a equipe"
      : (time.find((v) => semAcento(v.nome) === semAcento(quem))?.nome ??
        time.find((v) => semAcento(quem).startsWith(semAcento(primeiroNomeVendedor(v.nome))))?.nome ??
        quem);
    // O que o vendedor escreveu junto da transferência (nota interna ou
    // mensagem, até 2 min antes ou depois), sem os avisos automáticos (🤖📅📞).
    const escritas = msgs.filter(
      (m) =>
        m.senderBy === "user" &&
        !m.origin &&
        (m.type === "note" || m.type === "message") &&
        Math.abs(new Date(m.date).getTime() - t) <= TRANSF_NOTA_MS &&
        (m.message ?? "").trim() &&
        !SO_EMOJI_NO_COMECO.test(m.message ?? "")
    );
    const doVendedorTexto = escritas
      .map((m) => (m.type === "note" ? m.message!.trim() : `(mensagem que ${pelaContaDoTeo ? "a equipe" : primeiroNomeVendedor(vendedor)} mandou pro lead) ${m.message!.trim()}`))
      .join("\n");
    // Última call do lead (contexto e com quem remarcar).
    const { data: ultimaCall } = await supabase
      .from("teo_calls")
      .select("inicio, vendedor, status, presenca, presenca_nota")
      .eq("contact_id", p.contact_id)
      .neq("status", "diagnostico")
      .order("inicio", { ascending: false })
      .limit(1)
      .maybeSingle();
    const call = ultimaCall as { inicio: string; vendedor: string | null; status: string | null; presenca: string | null; presenca_nota: string | null } | null;
    const vendCall = call?.vendedor ?? (pelaContaDoTeo ? "o mesmo especialista com quem ele já falou" : vendedor);
    let ctxCall = "Sem call registrada no Téo pra este lead.";
    if (call) {
      const [dia, hora] = local(call.inicio).split("T");
      const passou = new Date(call.inicio).getTime() < agora;
      const situacao =
        call.status === "cancelada"
          ? "cancelada"
          : call.presenca === "realizada"
            ? "aconteceu"
            : call.presenca
              ? call.presenca
              : passou
                ? "sem registro de que aconteceu (provável falta)"
                : "ainda vai acontecer";
      ctxCall = `Última call: ${dia.slice(8, 10)}/${dia.slice(5, 7)} às ${hora} com ${call.vendedor ?? "?"}, ${situacao}${call.presenca_nota ? ` (${call.presenca_nota.slice(0, 200)})` : ""}.`;
    }
    const hora = local(transf.date).slice(11, 16);
    const texto = doVendedorTexto
      ? `${doVendedorTexto}\n\n(${pelaContaDoTeo ? "A equipe" : vendedor} transferiu a conversa pra você no Unnichat às ${hora}. ${ctxCall} Se for remarcar, é com ${vendCall}, pelo marcar_call; não cobre a falta.)`
      : `${pelaContaDoTeo ? "A equipe" : `O ${primeiroNomeVendedor(vendedor)}`} devolveu a conversa pra você. Leia o histórico e retome: se o lead faltou ou pediu pra remarcar, ofereça 2-3 horários livres com o MESMO vendedor (${vendCall}) e marque com marcar_call; não cobre a falta. (Transferiu no Unnichat às ${hora}. ${ctxCall})`;
    const ultimaEscrita = Math.max(t, ...escritas.map((m) => new Date(m.date).getTime()));
    const { data: pegou } = await supabase
      .from("teo_conversas")
      .update({
        estado: "em_conversa",
        motivo_humano: null,
        transferido_teo_em: new Date(ultimaEscrita).toISOString(),
        proxima_checagem: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq("contact_id", p.contact_id)
      .eq("estado", "humano")
      .select("contact_id");
    if (!pegou?.length) continue;
    const { error } = await supabase.from("teo_notas").insert({
      contact_id: p.contact_id,
      telefone: p.telefone,
      tipo: "agir",
      texto: texto.slice(0, 3900),
      autor: `${pelaContaDoTeo ? "Equipe" : vendedor} (transferiu no Unnichat)`,
    });
    await log(supabase, "transferência pro Téo", {
      contact_id: p.contact_id,
      nome: p.nome,
      vendedor,
      transferida_em: transf.date,
      com_texto: Boolean(doVendedorTexto),
      erro_nota: error?.message ?? null,
    });
    feitos.push(`transferida pro Téo ${p.nome} (${primeiroNomeVendedor(vendedor)})`);
  }
  return feitos;
}

async function rodar() {
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  if (!process.env.TEO_ANTHROPIC_API_KEY && !process.env.ANTHROPIC_API_KEY)
    return NextResponse.json({ error: "Sem TEO_ANTHROPIC_API_KEY nem ANTHROPIC_API_KEY." }, { status: 501 });

  const { data: cfg } = await supabase.from("teo_config").select("*").eq("id", 1).maybeSingle();
  if (!cfg?.ligado) return NextResponse.json({ ok: true, ligado: false });

  const inicio = Date.now();
  const calls = await cuidarDasCalls(supabase, cfg as Config);
  const black = await cuidarDaBlack(supabase, cfg as Config).catch(() => [] as string[]);
  const inscritos = await autoInscrever(supabase, cfg as Config);
  // Resposta ao convite do Diagnóstico que o Unnichat não avisou (Liziane, 04/12).
  const varredura = await varrerConvitesDiag(supabase, cfg as Config).catch(async (e) => {
    await log(supabase, "erro", { erro: `varredura diag: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
    return [] as string[];
  });
  // Comprador do Airbnb do Zero que respondeu e ficou sem resposta (05/12).
  const adz = await varrerAdz(supabase).catch(async (e) => {
    await log(supabase, "erro", { erro: `varredura adz: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
    return [] as string[];
  });
  const tags = await marcarTag(supabase, cfg as Config);
  // Vendedor transferiu a conversa pro Téo no Unnichat (Gusta, 11/12): vira
  // nota "agir" antes das notas, pra o Téo agir já nesta rodada.
  const transferencias = await assumirTransferencias(supabase, cfg as Config).catch(async (e) => {
    await log(supabase, "erro", { erro: `transferência pro Téo: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
    return [] as string[];
  });
  // Notas da equipe (WhatsApp do Téo no painel) antes da fila: "Agir agora"
  // roda já nesta rodada.
  const notas = await cuidarDasNotas(supabase, cfg as Config).catch(async (e) => {
    await log(supabase, "erro", { erro: `notas: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
    return [] as string[];
  });

  // Vácuo do vendedor (Gusta, 08/12): lead esperando o vendedor há 30 min úteis.
  const vacuo = await cobrirVacuoDoVendedor(supabase, cfg as Config).catch(async (e) => {
    await log(supabase, "erro", { erro: `vácuo do vendedor: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) });
    return [] as string[];
  });

  const campos = CAMPOS_CONVERSA;
  // Só as conversas cuja próxima checagem já chegou (as paradas são lidas
  // de forma espaçada). Se o filtro falhar, lê todas, como antes.
  const consulta = await supabase
    .from("teo_conversas")
    .select(campos)
    .eq("ativo", true)
    .in("estado", ["novo", "em_conversa", "encerrado"])
    .or(`proxima_checagem.is.null,proxima_checagem.lte.${new Date().toISOString()}`)
    .order("proxima_checagem", { ascending: true, nullsFirst: true });
  let conversas = consulta.data;
  if (consulta.error) {
    await log(supabase, "erro", { erro: `fila: ${consulta.error.message}` });
    conversas = (
      await supabase.from("teo_conversas").select(campos).eq("ativo", true).in("estado", ["novo", "em_conversa"])
    ).data;
  }
  const fila = [...((conversas ?? []) as Conversa[])];
  const resultado: Record<string, string> = {};

  async function pista() {
    while (fila.length > 0 && Date.now() - inicio < ORCAMENTO_MS) {
      const c = fila.shift()!;
      resultado[c.nome ?? c.contact_id] = await tratar(supabase!, c, cfg as Config);
    }
  }
  await Promise.all(Array.from({ length: PARALELO }, () => pista()));

  return NextResponse.json({ ok: true, calls, black, inscritos, varredura, adz, tags, transferencias, notas, vacuo, resultado, ms: Date.now() - inicio });
}

// Agendamento pelo Max (Fernando, 04/12: "se for pra mandar, sugere call e
// marca a call com os caras"). O Max manda pro lead o link /agendar; a página
// chama /api/agendar, que repassa pra cá (com o CRON_SECRET) e usa a mesma
// agenda e o mesmo convite do Teams do Téo. Só agenda quem conversou com o
// Max (max_contacts), pelo mesmo número de WhatsApp. A
// call entra em teo_calls com o contato do Unnichat do número do Canal; sem
// conversa do Téo, os avisos de véspera e de confirmação não saem por lá (o
// Max lembra na conversa dele).
function soDigitos(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

async function contatoDoMax(
  supabase: SupabaseClient,
  tel: string
): Promise<{ id: string; name: string | null; phone: string | null } | null> {
  if (tel.length < 10) return null;
  const { data } = await supabase
    .from("max_contacts")
    .select("id, name, phone, claimed_phone, last_seen_at")
    .or(`phone.like.*${tel.slice(-8)},claimed_phone.like.*${tel.slice(-8)}`)
    .order("last_seen_at", { ascending: false, nullsFirst: false })
    .limit(1);
  const c = (data ?? [])[0] as { id: string; name: string | null; phone: string | null } | undefined;
  return c ? { id: c.id, name: c.name, phone: c.phone } : null;
}

async function fichaDoMax(supabase: SupabaseClient, maxId: string): Promise<string> {
  const { data } = await supabase.from("max_facts").select("key, value, skipped").eq("contact_id", maxId);
  const rotulo: Record<string, string> = {
    imoveis: "Imóveis",
    papel: "Papel",
    cidade: "Cidade",
    plataformas: "Plataformas",
    preco: "Diária/preço",
    desde: "Anfitrião desde",
    meta: "Meta",
  };
  const fatos = ((data ?? []) as { key: string; value: string | null; skipped: boolean | null }[])
    .filter((f) => !f.skipped && f.value && rotulo[f.key])
    .map((f) => `${rotulo[f.key]}: ${String(f.value).replace(/\s+/g, " ").slice(0, 120)}`);
  return [
    "Veio do Max (análise grátis no WhatsApp do Max); o próprio lead escolheu o horário pelo link de agendamento.",
    fatos.length ? fatos.join(" · ") : "O Max ainda não tinha anotado imóveis nem meta.",
    "A conversa inteira com o Max está no painel, aba WhatsApp do Max.",
  ].join("\n");
}

type PedidoMax = { horario?: string; nome?: string; telefone?: string; email?: string };

async function agendaDoMax(): Promise<Response> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const { data: cfg } = await supabase.from("teo_config").select("*").eq("id", 1).maybeSingle();
  if (!cfg) return NextResponse.json({ horarios: [] });
  const livres = await horariosLivres(supabase, cfg as Config);
  return NextResponse.json({
    horarios: livres.map((l) => ({ horario: l.horario, especialista: primeiroNomeVendedor(l.vendedor) })),
  });
}

async function agendarPeloMax(p: PedidoMax): Promise<Response> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase não configurado." }, { status: 501 });
  const erro = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
  const nome = String(p.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = String(p.email ?? "").trim().toLowerCase();
  const horario = String(p.horario ?? "").trim().slice(0, 16);
  if (nome.length < 2 || /[@\d]/.test(nome)) return erro("Escreva seu nome.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro("Confira o e-mail: é por ele que vai o convite da call.");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(horario)) return erro("Escolha um horário.");
  const { data: telOk } = await supabase.rpc("foley_tel_whatsapp", { p: soDigitos(p.telefone) });
  const tel = soDigitos(telOk);
  if (tel.length < 12) return erro("Confira o WhatsApp, com DDD.");
  const max = await contatoDoMax(supabase, tel);
  if (!max) {
    return erro("Use o mesmo número de WhatsApp em que você conversou com o Max. Se tiver dúvida, chama o Max que ele te ajuda.");
  }
  const { data: cfg } = await supabase.from("teo_config").select("*").eq("id", 1).maybeSingle();
  if (!cfg) return erro("Agenda indisponível agora. Tente de novo em alguns minutos.", 503);
  const { data: cid } = await supabase.rpc("foley_unnichat_contato", { p_phone: tel, p_nome: nome });
  const contactId = typeof cid === "string" && cid ? cid : null;
  if (!contactId) return erro("Não consegui registrar seu contato agora. Tente de novo em alguns minutos.", 503);

  // Já tem call pela frente: não marca outra (o link da página não vira
  // máquina de calls); devolve a que existe.
  const { data: ja } = await supabase
    .from("teo_calls")
    .select("id, inicio, vendedor, meet_url")
    .eq("contact_id", contactId)
    .neq("status", "cancelada")
    .gte("inicio", new Date().toISOString())
    .order("inicio")
    .limit(1);
  if (ja?.length) {
    const k = ja[0];
    return NextResponse.json({
      ok: true,
      ja_tinha: true,
      horario: local(k.inicio as string),
      especialista: k.vendedor ? primeiroNomeVendedor(k.vendedor as string) : null,
      link: (k.meet_url as string | null) ?? null,
    });
  }

  const livres = await horariosLivres(supabase, cfg as Config, null, contactId);
  const slot = livres.find((l) => l.horario === horario);
  if (!slot) return NextResponse.json({ error: "Esse horário acabou de ser ocupado. Escolha outro.", ocupado: true }, { status: 409 });

  const resumo = await fichaDoMax(supabase, max.id);
  const { data: nova, error } = await supabase
    .from("teo_calls")
    .insert({ contact_id: contactId, nome, inicio: `${horario}:00-03:00`, email, resumo, vendedor: slot.vendedor })
    .select("id, nome, inicio, email, vendedor, resumo")
    .single();
  if (error || !nova) {
    return /duplicate|unique/i.test(error?.message ?? "")
      ? NextResponse.json({ error: "Esse horário acabou de ser ocupado. Escolha outro.", ocupado: true }, { status: 409 })
      : erro("Não consegui marcar agora. Tente de novo em alguns minutos.", 500);
  }
  const [dia, hora] = horario.split("T");
  const quando = `${dia.slice(8, 10)}/${dia.slice(5, 7)} às ${hora}`;
  await anotar(supabase, contactId, `📅 Call marcada pelo Max: ${quando} com ${slot.vendedor} — ${email}\n${resumo}`).catch(() => null);
  await log(supabase, "call marcada pelo Max", { contact_id: contactId, max_contact_id: max.id, nome, horario, email, vendedor: slot.vendedor });
  await criarConvite(supabase, cfg as Config, nova).catch(() => false);
  await notificarCall({
    id: String(nova.id),
    nome,
    inicio: String(nova.inicio),
    vendedor: slot.vendedor,
    remarcada: false,
  }).catch(() => null);
  const { data: comLink } = await supabase.from("teo_calls").select("meet_url").eq("id", nova.id).maybeSingle();
  const sala = (comLink?.meet_url as string | null) ?? null;
  // Nota interna pro Max (a ponte da VPS entrega na conversa dele, o lead não
  // vê): ele fica sabendo da call e faz os lembretes, que o Téo não faz aqui.
  await supabase
    .from("max_notas")
    .insert({
      contact_id: max.id,
      telefone: soDigitos(max.phone) || tel,
      tipo: "contexto",
      autor: "Agenda do painel",
      texto:
        `Equipe (agenda): ${nome} marcou a call pelo link de agendamento: ${quando}, com ${primeiroNomeVendedor(slot.vendedor)}, ` +
        `por vídeo no Teams, 20 min. ${sala ? `Link da sala: ${sala}. ` : "O convite com o link da sala foi pro e-mail do lead. "}` +
        "O Téo não acompanha essa call: confirma com o lead na véspera (ou de manhã, se for hoje) e manda o link da sala uns 15 min antes. " +
        "Se ele não puder, manda o link de agendamento de novo pra escolher outro horário.",
    })
    .then(
      () => null,
      () => null
    );
  return NextResponse.json({
    ok: true,
    horario,
    especialista: primeiroNomeVendedor(slot.vendedor),
    link: sala,
  });
}

// GET: cron da Vercel (vercel.json); ?agenda=max devolve os horários livres
// pro link de agendamento do Max. POST: disparo manual, já logado; com
// {"acao":"agendar_max"} marca a call pedida pela página do Max.
// A autorização fica no proxy (src/proxy.ts) para todo /api/sync.
export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("agenda") === "max") return agendaDoMax();
  return rodar();
}

export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => null)) as ({ acao?: string } & PedidoMax) | null;
  if (corpo?.acao === "agendar_max") return agendarPeloMax(corpo);
  return rodar();
}
