// Agenda própria do vendedor (Gusta, 10/12: o Flávio marca call na agenda dele
// e o Téo marcava outra no mesmo horário). Cada vendedor pode ter em
// teo_config.vendedores[].agendas_ics a lista de links .ics da agenda onde ele
// marca as próprias calls (Google Agenda > Configurações > a agenda > Integrar
// agenda > "Endereço secreto no formato iCal"). Os eventos "ocupado" desses
// links bloqueiam o horário no Téo como uma call marcada, com a mesma
// distância de intervaloDe().
//
// Regras:
// - ignora evento de dia inteiro, evento "livre" (TRANSP:TRANSPARENT) e
//   cancelado (STATUS:CANCELLED);
// - expande repetição simples (RRULE DAILY/WEEKLY/MONTHLY com INTERVAL, COUNT,
//   UNTIL, BYDAY, BYMONTHDAY), EXDATE e ocorrência alterada (RECURRENCE-ID);
// - cache de 5 min por link e timeout de 5 s: se o link falhar, o Téo segue
//   sem ele (nunca derruba a agenda) e quem chama registra no log.

// exato: só bloqueia o horário se a call (40 min) encostar no compromisso
// (Outlook, onde a daily das 17h já mora: a call das 16h10 e a das 17h40 cabem).
export type Ocupado = { ini: number; fim: number; titulo: string; exato?: boolean };

const CACHE_MS = 5 * 60_000;
const TIMEOUT_MS = 5_000;
const MAX_BYTES = 5_000_000;
const MAX_OCORRENCIAS = 20_000;

type Cache = { em: number; eventos: Ocupado[] | null; erro: string | null };
const cache = new Map<string, Cache>();

// ---------- leitura do texto .ics ----------

type Prop = { nome: string; params: Record<string, string>; valor: string };

function linhas(texto: string): string[] {
  // "Unfolding": linha que começa com espaço/tab continua a anterior.
  const brutas = texto.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const res: string[] = [];
  for (const l of brutas) {
    if ((l.startsWith(" ") || l.startsWith("\t")) && res.length) res[res.length - 1] += l.slice(1);
    else if (l.length) res.push(l);
  }
  return res;
}

function prop(linha: string): Prop | null {
  // NOME;P1=a;P2="b:c":valor  (o ':' dentro de aspas não separa)
  let aspas = false;
  let corte = -1;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') aspas = !aspas;
    else if (ch === ":" && !aspas) {
      corte = i;
      break;
    }
  }
  if (corte < 0) return null;
  const cabeca = linha.slice(0, corte);
  const valor = linha.slice(corte + 1);
  const partes = cabeca.split(";");
  const params: Record<string, string> = {};
  for (const p of partes.slice(1)) {
    const i = p.indexOf("=");
    if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1).replace(/^"|"$/g, "");
  }
  return { nome: partes[0].toUpperCase(), params, valor };
}

// ---------- datas ----------

type Parede = { a: number; m: number; d: number; h: number; mi: number; s: number };

// Diferença (ms) entre o relógio de parede no fuso e o UTC naquele instante.
function offsetDoFuso(ms: number, tz: string): number {
  try {
    const f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const p: Record<string, number> = {};
    for (const x of f.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = Number(x.value);
    const parede = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
    return parede - Math.floor(ms / 1000) * 1000;
  } catch {
    return -3 * 3600_000; // fuso desconhecido: horário de Brasília
  }
}

function paredeParaMs(w: Parede, tz: string | null): number {
  const comoUtc = Date.UTC(w.a, w.m - 1, w.d, w.h, w.mi, w.s);
  const fuso = tz || "America/Sao_Paulo";
  // duas passadas resolvem a virada de horário de verão
  let ms = comoUtc - offsetDoFuso(comoUtc, fuso);
  ms = comoUtc - offsetDoFuso(ms, fuso);
  return ms;
}

type Quando = { ms: number; diaInteiro: boolean; parede: Parede; tz: string | null; utc: boolean };

function lerData(p: Prop): Quando | null {
  const v = p.valor.trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z?))?$/.exec(v);
  if (!m) return null;
  const parede: Parede = {
    a: Number(m[1]),
    m: Number(m[2]),
    d: Number(m[3]),
    h: Number(m[4] ?? 0),
    mi: Number(m[5] ?? 0),
    s: Number(m[6] ?? 0),
  };
  const diaInteiro = p.params.VALUE === "DATE" || m[4] === undefined;
  const utc = m[7] === "Z";
  const tz = utc ? "UTC" : p.params.TZID ?? null;
  return { ms: paredeParaMs(parede, tz), diaInteiro, parede, tz, utc };
}

function lerDuracao(v: string): number {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return 0;
  const ms =
    (Number(m[2] ?? 0) * 7 * 86400 + Number(m[3] ?? 0) * 86400 + Number(m[4] ?? 0) * 3600 + Number(m[5] ?? 0) * 60 + Number(m[6] ?? 0)) *
    1000;
  return m[1] === "-" ? -ms : ms;
}

// ---------- eventos ----------

type Evento = {
  uid: string;
  ini: Quando;
  fimMs: number | null;
  duracaoMs: number | null;
  rrule: string | null;
  exdates: number[];
  recurrenceId: number | null;
  transparente: boolean;
  cancelado: boolean;
  titulo: string;
};

function eventosDoTexto(texto: string): Evento[] {
  const res: Evento[] = [];
  let atual: Prop[] | null = null;
  let profundidade = 0; // VALARM dentro do VEVENT
  for (const l of linhas(texto)) {
    const p = prop(l);
    if (!p) continue;
    if (p.nome === "BEGIN" && p.valor.toUpperCase() === "VEVENT") {
      atual = [];
      profundidade = 0;
      continue;
    }
    if (!atual) continue;
    if (p.nome === "BEGIN") {
      profundidade++;
      continue;
    }
    if (p.nome === "END" && profundidade > 0) {
      profundidade--;
      continue;
    }
    if (p.nome === "END" && p.valor.toUpperCase() === "VEVENT") {
      const ev = montar(atual);
      if (ev) res.push(ev);
      atual = null;
      continue;
    }
    if (profundidade === 0) atual.push(p);
  }
  return res;
}

function montar(props: Prop[]): Evento | null {
  const um = (n: string) => props.find((p) => p.nome === n) ?? null;
  const dt = um("DTSTART");
  const ini = dt ? lerData(dt) : null;
  if (!ini) return null;
  const dtFim = um("DTEND");
  const fim = dtFim ? lerData(dtFim) : null;
  const dur = um("DURATION");
  const exdates: number[] = [];
  for (const p of props.filter((x) => x.nome === "EXDATE")) {
    for (const v of p.valor.split(",")) {
      const q = lerData({ ...p, valor: v });
      if (q) exdates.push(q.ms);
    }
  }
  const rid = um("RECURRENCE-ID");
  return {
    uid: um("UID")?.valor ?? "",
    ini,
    fimMs: fim ? fim.ms : null,
    duracaoMs: dur ? lerDuracao(dur.valor) : null,
    rrule: um("RRULE")?.valor ?? null,
    exdates,
    recurrenceId: rid ? (lerData(rid)?.ms ?? null) : null,
    transparente: (um("TRANSP")?.valor ?? "").toUpperCase() === "TRANSPARENT",
    cancelado: (um("STATUS")?.valor ?? "").toUpperCase() === "CANCELLED",
    titulo: (um("SUMMARY")?.valor ?? "").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\n/gi, " ").slice(0, 80),
  };
}

const DIAS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Inícios (ms) das ocorrências de um evento que repete, até `ate`.
function ocorrencias(ev: Evento, ate: number): number[] {
  const regra: Record<string, string> = {};
  for (const par of (ev.rrule ?? "").split(";")) {
    const i = par.indexOf("=");
    if (i > 0) regra[par.slice(0, i).toUpperCase()] = par.slice(i + 1).toUpperCase();
  }
  const freq = regra.FREQ;
  const intervalo = Math.max(1, Number(regra.INTERVAL ?? 1) || 1);
  const count = regra.COUNT ? Number(regra.COUNT) : Infinity;
  let until = Infinity;
  if (regra.UNTIL) {
    const u = lerData({ nome: "UNTIL", params: {}, valor: regra.UNTIL });
    if (u) until = u.diaInteiro ? u.ms + 86400_000 - 1 : u.ms;
  }
  const limite = Math.min(ate, until);
  const w = ev.ini.parede;
  const tz = ev.ini.tz;
  // relógio de parede como "dia" contínuo (UTC só pra contar dias)
  const diaBase = Date.UTC(w.a, w.m - 1, w.d);
  const emMs = (diaUtc: number) => {
    const d = new Date(diaUtc);
    return paredeParaMs({ a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: w.h, mi: w.mi, s: w.s }, tz);
  };
  const res: number[] = [];
  let n = 0;
  const push = (ms: number): boolean => {
    if (ms < ev.ini.ms) return true;
    if (ms > limite || n >= count || res.length >= MAX_OCORRENCIAS) return false;
    n++;
    res.push(ms);
    return true;
  };
  const byday = (regra.BYDAY ?? "")
    .split(",")
    .map((x) => DIAS[x.replace(/^[+-]?\d+/, "")])
    .filter((x) => x !== undefined);
  if (freq === "DAILY") {
    for (let k = 0; k < MAX_OCORRENCIAS; k++) {
      const dia = diaBase + k * intervalo * 86400_000;
      const dow = new Date(dia).getUTCDay();
      if (byday.length && !byday.includes(dow)) continue;
      if (!push(emMs(dia))) break;
    }
  } else if (freq === "WEEKLY") {
    const dias = byday.length ? [...byday].sort((a, b) => a - b) : [new Date(diaBase).getUTCDay()];
    const inicioSemana = diaBase - new Date(diaBase).getUTCDay() * 86400_000; // domingo
    let parar = false;
    for (let k = 0; k < MAX_OCORRENCIAS && !parar; k++) {
      const semana = inicioSemana + k * intervalo * 7 * 86400_000;
      for (const dow of dias) {
        if (!push(emMs(semana + dow * 86400_000))) {
          parar = true;
          break;
        }
      }
      if (semana > limite + 7 * 86400_000) break;
    }
  } else if (freq === "MONTHLY") {
    const diasMes = (regra.BYMONTHDAY ?? String(w.d)).split(",").map(Number).filter((x) => x > 0);
    if (regra.BYDAY) return [ev.ini.ms]; // "2ª terça do mês" etc.: só a primeira (raro em agenda de call)
    for (let k = 0; k < 1200; k++) {
      const a = w.a + Math.floor((w.m - 1 + k * intervalo) / 12);
      const m = ((w.m - 1 + k * intervalo) % 12) + 1;
      let fim = false;
      for (const d of diasMes) {
        const dia = Date.UTC(a, m - 1, d);
        if (new Date(dia).getUTCMonth() !== m - 1) continue; // dia 31 em mês de 30
        if (!push(emMs(dia))) {
          fim = true;
          break;
        }
      }
      if (fim || Date.UTC(a, m - 1, 1) > limite) break;
    }
  } else {
    return [ev.ini.ms]; // YEARLY ou regra desconhecida: só a ocorrência original
  }
  return res;
}

/** Eventos "ocupado" do texto .ics que tocam a janela [de, ate]. */
export function ocupadosDoIcs(texto: string, de: number, ate: number): Ocupado[] {
  const eventos = eventosDoTexto(texto);
  // ocorrências alteradas (RECURRENCE-ID) substituem a original
  const alteradas = new Map<string, Set<number>>();
  for (const e of eventos) {
    if (e.recurrenceId != null) {
      const s = alteradas.get(e.uid) ?? new Set<number>();
      s.add(e.recurrenceId);
      alteradas.set(e.uid, s);
    }
  }
  const res: Ocupado[] = [];
  for (const e of eventos) {
    if (e.ini.diaInteiro || e.transparente || e.cancelado) continue;
    const dur = e.fimMs != null ? e.fimMs - e.ini.ms : e.duracaoMs ?? 0;
    if (dur <= 0) continue;
    const inicios = e.rrule && e.recurrenceId == null ? ocorrencias(e, ate) : [e.ini.ms];
    const fora = new Set<number>([...e.exdates, ...(e.recurrenceId == null ? (alteradas.get(e.uid) ?? []) : [])]);
    for (const ini of inicios) {
      if (fora.has(ini)) continue;
      const fim = ini + dur;
      if (fim <= de || ini >= ate) continue;
      res.push({ ini, fim, titulo: e.titulo });
    }
  }
  return res.sort((a, b) => a.ini - b.ini);
}

// ---------- busca com cache ----------

/** Lê um link .ics (com cache de 5 min). Devolve null + erro se falhar. */
export async function lerIcs(
  url: string,
  de: number,
  ate: number
): Promise<{ eventos: Ocupado[] | null; erro: string | null; doCache: boolean }> {
  const agora = Date.now();
  const c = cache.get(url);
  if (c && agora - c.em < CACHE_MS) {
    return { eventos: c.eventos ? c.eventos.filter((e) => e.fim > de && e.ini < ate) : null, erro: c.erro, doCache: true };
  }
  let eventos: Ocupado[] | null = null;
  let erro: string | null = null;
  try {
    if (!/^https:\/\//i.test(url)) throw new Error("link não é https");
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(url.replace(/^webcal:/i, "https:"), { signal: ctrl.signal, cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const texto = await r.text();
      if (texto.length > MAX_BYTES) throw new Error("arquivo grande demais");
      if (!texto.includes("BEGIN:VCALENDAR")) throw new Error("não é um arquivo iCal");
      // guarda a janela inteira de hoje-1 a hoje+7 no cache (quem chama filtra)
      eventos = ocupadosDoIcs(texto, agora - 86400_000, agora + 8 * 86400_000);
    } finally {
      clearTimeout(t);
    }
  } catch (e) {
    erro = e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : String(e);
  }
  cache.set(url, { em: agora, eventos, erro });
  return { eventos: eventos ? eventos.filter((e) => e.fim > de && e.ini < ate) : null, erro, doCache: false };
}

/** Ocupados de cada vendedor nos links dele. Link que falha é pulado e vai em
 * `erros` (só na hora em que falhou, não a cada leitura do cache: log sem spam). */
export async function ocupadosDosVendedores(
  vendedores: { nome: string; agendas_ics?: string[] | null }[],
  de: number,
  ate: number
): Promise<{ porVendedor: Map<string, Ocupado[]>; erros: { vendedor: string; link: string; erro: string }[] }> {
  const porVendedor = new Map<string, Ocupado[]>();
  const erros: { vendedor: string; link: string; erro: string }[] = [];
  const tarefas: Promise<void>[] = [];
  for (const v of vendedores) {
    const links = Array.isArray(v.agendas_ics) ? v.agendas_ics.filter((x) => typeof x === "string" && x.trim()) : [];
    for (const link of links) {
      tarefas.push(
        lerIcs(link.trim(), de, ate).then(({ eventos, erro, doCache }) => {
          if (eventos) porVendedor.set(v.nome, [...(porVendedor.get(v.nome) ?? []), ...eventos]);
          else if (!doCache) erros.push({ vendedor: v.nome, link: esconder(link), erro: erro ?? "?" });
        })
      );
    }
  }
  await Promise.all(tarefas);
  return { porVendedor, erros };
}

// O link é secreto: no log só o começo.
function esconder(link: string): string {
  return link.replace(/(private-)[0-9a-f]+/i, "$1***").slice(0, 90);
}

// ---------- agenda Outlook (Microsoft 365) pelo ocupado/livre ----------
// (Gusta/Flávio, 14/12: a agenda dos vendedores é a do Outlook da Pitacus, o
// mesmo Microsoft 365 do anfitriao@.) O app do Canal não lê o calendário de
// outra caixa (política de acesso do tenant), mas o getSchedule pelo
// organizador devolve o ocupado/livre de qualquer pessoa do tenant, sem link
// nenhum. Entra como "ocupado" tudo que não é "free" (busy, tentative, oof,
// workingElsewhere). O convite da própria call do Téo também aparece aqui; quem
// chama tira pelo mesmo início, como no .ics. Cache de 2 min, timeout de 5 s:
// falhou, o Téo segue sem (nunca derruba a agenda).

const CACHE_OUTLOOK_MS = 2 * 60_000;
const cacheOutlook = new Map<string, { em: number; porEmail: Map<string, Ocupado[]> | null; erro: string | null }>();

export async function ocupadosOutlook(
  auth: Record<string, string>,
  organizador: string,
  emails: string[],
  de: number,
  ate: number
): Promise<{ porEmail: Map<string, Ocupado[]>; erro: string | null }> {
  const lista = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))].sort();
  if (!lista.length) return { porEmail: new Map(), erro: null };
  const chave = lista.join(",");
  const agora = Date.now();
  const c = cacheOutlook.get(chave);
  const filtrar = (m: Map<string, Ocupado[]>) =>
    new Map([...m].map(([k, v]) => [k, v.filter((e) => e.fim > de && e.ini < ate)] as [string, Ocupado[]]));
  if (c && agora - c.em < CACHE_OUTLOOK_MS) return { porEmail: c.porEmail ? filtrar(c.porEmail) : new Map(), erro: c.porEmail ? null : c.erro };
  const janelaDe = agora - 86400_000;
  const janelaAte = agora + 8 * 86400_000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  let porEmail: Map<string, Ocupado[]> | null = null;
  let erro: string | null = null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(organizador)}/calendar/getSchedule`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        schedules: lista,
        startTime: { dateTime: iso(janelaDe), timeZone: "UTC" },
        endTime: { dateTime: iso(janelaAte), timeZone: "UTC" },
        availabilityViewInterval: 15,
      }),
      signal: ctrl.signal,
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as {
      value?: { scheduleId: string; error?: { message?: string } | null; scheduleItems?: { status: string; subject?: string; start: { dateTime: string }; end: { dateTime: string } }[] }[];
    } | null;
    if (!r.ok || !j?.value) throw new Error(`getSchedule HTTP ${r.status}`);
    porEmail = new Map();
    const erros: string[] = [];
    for (const s of j.value) {
      if (s.error) erros.push(`${s.scheduleId}: ${s.error.message ?? "erro"}`);
      const evs: Ocupado[] = [];
      for (const i of s.scheduleItems ?? []) {
        if (String(i.status).toLowerCase() === "free") continue;
        const ini = Date.parse(`${i.start.dateTime.slice(0, 19)}Z`);
        const fim = Date.parse(`${i.end.dateTime.slice(0, 19)}Z`);
        if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) continue;
        if (fim - ini >= 20 * 3600_000) continue; // dia inteiro
        evs.push({ ini, fim, titulo: (i.subject ?? "Outlook").slice(0, 80), exato: true });
      }
      porEmail.set(s.scheduleId.toLowerCase(), evs);
    }
    if (erros.length) erro = erros.join("; ");
  } catch (e) {
    erro = e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : String(e);
  } finally {
    clearTimeout(t);
  }
  cacheOutlook.set(chave, { em: agora, porEmail, erro });
  return { porEmail: porEmail ? filtrar(porEmail) : new Map(), erro };
}
