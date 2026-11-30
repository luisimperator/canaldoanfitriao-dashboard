// Saúde dos números do WhatsApp (API oficial) no topo de /custos/whatsapp
// (Fernando, 30/11: "medidor de saude nos nossos numeros do Meta").
// Os dados vêm da Meta, só leitura (migração 0164, painel_whatsapp_saude);
// aqui ficam as regras do semáforo e as traduções pra tela.

export type Nivel = "verde" | "amarelo" | "vermelho";

export interface NumeroSaude {
  dia: string;
  phone_id: string;
  waba_id: string;
  conta: string | null;
  numero: string | null;
  nome: string | null;
  qualidade: string | null;
  pior_qualidade: string | null;
  limite: string | null;
  status: string | null;
  nome_status: string | null;
  pode_enviar: string | null;
  avisos: string[] | null;
  atualizado_em: string;
}

export interface ContaSaude {
  waba_id: string;
  nome: string | null;
  revisao: string | null;
  pode_enviar: string | null;
  modelos: number;
  pausados: number;
  desativados: number;
  qualidade_baixa: number;
}

export interface HistoricoSaude {
  dia: string;
  phone_id: string;
  numero: string | null;
  pior_qualidade: string | null;
  limite: string | null;
  status: string | null;
  pode_enviar: string | null;
}

export interface ModeloProblema {
  template_id: string;
  nome: string;
  categoria: string | null;
  status: string | null;
  qualidade: string | null;
  conta: string | null;
}

export interface PainelSaude {
  atualizado_em: string | null;
  numeros: NumeroSaude[];
  contas: ContaSaude[];
  historico: HistoricoSaude[];
  modelos_problema: ModeloProblema[];
}

export function normalizarSaude(p: unknown): PainelSaude {
  const j = (p ?? {}) as Partial<PainelSaude>;
  return {
    atualizado_em: j.atualizado_em ?? null,
    numeros: j.numeros ?? [],
    contas: (j.contas ?? []).map((c) => ({
      ...c,
      modelos: Number(c.modelos ?? 0),
      pausados: Number(c.pausados ?? 0),
      desativados: Number(c.desativados ?? 0),
      qualidade_baixa: Number(c.qualidade_baixa ?? 0),
    })),
    historico: j.historico ?? [],
    modelos_problema: j.modelos_problema ?? [],
  };
}

const PESO: Record<Nivel, number> = { verde: 0, amarelo: 1, vermelho: 2 };

export function pior(a: Nivel, b: Nivel): Nivel {
  return PESO[b] > PESO[a] ? b : a;
}

export function nivelQualidade(q: string | null | undefined): Nivel | null {
  switch ((q ?? "").toUpperCase()) {
    case "GREEN":
      return "verde";
    case "YELLOW":
      return "amarelo";
    case "RED":
      return "vermelho";
    default:
      return null;
  }
}

export function nomeQualidade(q: string | null | undefined): string {
  switch ((q ?? "").toUpperCase()) {
    case "GREEN":
      return "Alta (verde)";
    case "YELLOW":
      return "Média (amarelo)";
    case "RED":
      return "Baixa (vermelho)";
    default:
      return "Sem nota";
  }
}

export function nomeLimite(l: string | null | undefined): string {
  switch ((l ?? "").toUpperCase()) {
    case "TIER_50":
      return "50 pessoas/24 h";
    case "TIER_250":
      return "250 pessoas/24 h";
    case "TIER_1K":
      return "1 mil pessoas/24 h";
    case "TIER_2K":
      return "2 mil pessoas/24 h";
    case "TIER_10K":
      return "10 mil pessoas/24 h";
    case "TIER_100K":
      return "100 mil pessoas/24 h";
    case "TIER_UNLIMITED":
      return "Sem limite";
    default:
      return l ?? "—";
  }
}

export function nomeStatusNumero(s: string | null | undefined): string {
  switch ((s ?? "").toUpperCase()) {
    case "CONNECTED":
      return "Conectado";
    case "FLAGGED":
      return "Sinalizado pela Meta";
    case "RESTRICTED":
      return "Restrito";
    case "BANNED":
      return "Banido";
    case "DISCONNECTED":
      return "Desconectado";
    case "PENDING":
      return "Pendente";
    case "RATE_LIMITED":
      return "Limitado por volume";
    default:
      return s ?? "—";
  }
}

export function nomeStatusNome(s: string | null | undefined): string {
  switch ((s ?? "").toUpperCase()) {
    case "APPROVED":
    case "AVAILABLE_WITHOUT_REVIEW":
      return "Aprovado";
    case "PENDING_REVIEW":
      return "Em análise";
    case "DECLINED":
      return "Recusado";
    case "EXPIRED":
      return "Expirado";
    case "NONE":
      return "Sem nome";
    default:
      return s ?? "—";
  }
}

export function nomePodeEnviar(s: string | null | undefined): string {
  switch ((s ?? "").toUpperCase()) {
    case "AVAILABLE":
      return "Envio liberado";
    case "LIMITED":
      return "Envio limitado";
    case "BLOCKED":
      return "Envio bloqueado";
    default:
      return s ?? "—";
  }
}

const AVISOS: [RegExp, string][] = [
  [
    /display name has not been approved/i,
    "Nome de exibição ainda não aprovado: a Meta só sobe o limite de envio depois da aprovação.",
  ],
];

export function traduzirAviso(a: string): string {
  return AVISOS.find(([re]) => re.test(a))?.[1] ?? a;
}

/** Nível de um número e os motivos, em português. */
export function avaliarNumero(n: NumeroSaude): { nivel: Nivel; motivos: string[] } {
  let nivel: Nivel = "verde";
  const motivos: string[] = [];
  const marca = (nv: Nivel, m: string) => {
    nivel = pior(nivel, nv);
    motivos.push(m);
  };

  const q = nivelQualidade(n.qualidade);
  if (q === "vermelho") marca("vermelho", "qualidade baixa (vermelho)");
  else if (q === "amarelo") marca("amarelo", "qualidade média (amarelo)");
  const pq = nivelQualidade(n.pior_qualidade);
  if (pq && q && PESO[pq] > PESO[q]) marca("amarelo", `caiu pra ${nomeQualidade(n.pior_qualidade).toLowerCase()} hoje`);

  const st = (n.status ?? "").toUpperCase();
  if (st && st !== "CONNECTED") {
    marca(["BANNED", "RESTRICTED", "FLAGGED", "DISCONNECTED"].includes(st) ? "vermelho" : "amarelo", nomeStatusNumero(st).toLowerCase());
  }

  const pe = (n.pode_enviar ?? "").toUpperCase();
  if (pe === "BLOCKED") marca("vermelho", "a Meta bloqueou o envio");
  else if (pe === "LIMITED") marca("amarelo", "envio limitado pela Meta");

  const ns = (n.nome_status ?? "").toUpperCase();
  if (ns === "DECLINED") marca("amarelo", "nome de exibição recusado");
  else if (ns === "PENDING_REVIEW") marca("amarelo", "nome de exibição em análise");

  const lim = (n.limite ?? "").toUpperCase();
  if (["TIER_50", "TIER_250"].includes(lim)) marca("amarelo", `limite baixo (${nomeLimite(lim)})`);

  return { nivel, motivos };
}

export function avaliarConta(c: ContaSaude): { nivel: Nivel; motivos: string[] } {
  let nivel: Nivel = "verde";
  const motivos: string[] = [];
  if (c.desativados > 0) {
    nivel = pior(nivel, "vermelho");
    motivos.push(`${c.desativados} modelo(s) desativado(s)`);
  }
  if (c.pausados > 0) {
    nivel = pior(nivel, "amarelo");
    motivos.push(`${c.pausados} modelo(s) pausado(s)`);
  }
  if (c.qualidade_baixa > 0) {
    nivel = pior(nivel, "amarelo");
    motivos.push(`${c.qualidade_baixa} modelo(s) com qualidade baixa`);
  }
  const rv = (c.revisao ?? "").toUpperCase();
  if (rv && rv !== "APPROVED") {
    nivel = pior(nivel, rv === "REJECTED" ? "vermelho" : "amarelo");
    motivos.push(`conta em revisão (${c.revisao})`);
  }
  const pe = (c.pode_enviar ?? "").toUpperCase();
  if (pe === "BLOCKED") {
    nivel = pior(nivel, "vermelho");
    motivos.push("conta bloqueada pra envio");
  } else if (pe === "LIMITED") {
    nivel = pior(nivel, "amarelo");
    motivos.push("conta com envio limitado");
  }
  return { nivel, motivos };
}

/** Dias (do mais antigo pro mais novo) com o pior nível de cada número. */
export function historicoPorNumero(h: HistoricoSaude[], dias: string[]): Map<string, (Nivel | null)[]> {
  const m = new Map<string, Map<string, Nivel>>();
  for (const r of h) {
    let nv: Nivel = nivelQualidade(r.pior_qualidade) ?? "verde";
    const pe = (r.pode_enviar ?? "").toUpperCase();
    const st = (r.status ?? "").toUpperCase();
    if (pe === "BLOCKED" || ["BANNED", "RESTRICTED", "FLAGGED", "DISCONNECTED"].includes(st)) nv = "vermelho";
    if (!m.has(r.phone_id)) m.set(r.phone_id, new Map());
    m.get(r.phone_id)!.set(r.dia, nv);
  }
  const out = new Map<string, (Nivel | null)[]>();
  for (const [pid, porDia] of m) out.set(pid, dias.map((d) => porDia.get(d) ?? null));
  return out;
}

/** Leitura da Meta com mais de 3 h (o cron roda de hora em hora). */
export function leituraAtrasada(iso: string | null): boolean {
  return iso ? Date.now() - new Date(iso).getTime() > 3 * 3600_000 : true;
}
