"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lightbox } from "@/components/Lightbox";
import { BolhaNota, CaixaNota, type Nota } from "@/components/MaxNota";
import { BolhaEnvio, CaixaEnvio, type EnvioPainel } from "@/components/PainelEnvio";

// WhatsApp do Max: as conversas do Max (concierge do CdA), no visual do
// WhatsApp. Lê o espelho do app do Max (max_messages), sem os registros
// internos do agente. Escreve duas coisas: a nota interna pro Max (MaxNota /
// max_notas), que o cliente nunca vê, e a mensagem direta pro cliente
// (PainelEnvio / painel_envios), que sai pelo número do Max com o nome de quem mandou. A lista atualiza a cada
// 15 s e a conversa aberta a cada 8 s; com a aba escondida, para de buscar.

type Perfil = "assinante" | "aluno" | "lead" | "equipe";

interface Conversa {
  contact_id: string;
  nome: string | null;
  telefone: string | null;
  perfil: Perfil;
  produtos: string | null;
  ultima_em: string | null;
  ultimo_texto: string | null;
  ultimo_de: "cliente" | "max";
  ultimo_canal: string | null;
  total: number;
  usa_app: boolean | null;
}

interface Msg {
  id: string;
  d: string;
  s: "c" | "m";
  ch: string | null;
  ty: string;
  tx: string | null;
  arq: string[];
  u: string | null;
  nm: string | null;
}

interface Detalhe {
  contato: { id: string; name: string | null; phone: string | null; created_at: string | null };
  msgs: Msg[];
  escondidas: number;
  cortada: boolean;
  linksEm?: number; // quando os links assinados das mídias foram gerados
}

// Os links das mídias valem 1 h. A conversa recarrega a cada 8 s; se o link
// mudasse a cada recarga, a foto piscava e o áudio tocando voltava do zero.
// Então reaproveita o link de cada mensagem por até 50 min.
const LINKS_MS = 50 * 60_000;
function mantemLinks(antes: Detalhe | null, novo: Detalhe): Detalhe {
  const agora = Date.now();
  if (!antes || antes.contato.id !== novo.contato.id || !antes.linksEm || agora - antes.linksEm > LINKS_MS) {
    return { ...novo, linksEm: agora };
  }
  const velhos = new Map(antes.msgs.filter((m) => m.u).map((m) => [m.id, m.u]));
  return {
    ...novo,
    linksEm: antes.linksEm,
    // Só reaproveita se é o mesmo arquivo (o áudio pode ter ganhado a cópia M4A).
    msgs: novo.msgs.map((m) => {
      const v = m.u ? velhos.get(m.id) : undefined;
      return v && v.split("?")[0] === m.u!.split("?")[0] ? { ...m, u: v } : m;
    }),
  };
}

interface Sync {
  ultima_msg: string | null;
  ultima_whatsapp: string | null;
  ultima_app: string | null;
}

type Filtro = "todas" | "assinante" | "aluno" | "lead" | "equipe" | "app" | "esperando";

const LISTA_MS = 15_000;
const CONVERSA_MS = 8_000;
const ATRASO_MIN = 30; // espelho sem mensagem nova há mais que isso = aviso
const TZ = "America/Sao_Paulo";

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

function diaChave(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ });
}

function quando(iso: string | null): string {
  if (!iso) return "";
  return diaChave(iso) === diaChave(new Date().toISOString())
    ? hora(iso)
    : new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
}

function dataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

function haQuanto(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
  return `há ${Math.floor(h / 24)} dias`;
}

function rotuloDia(iso: string): string {
  const hoje = diaChave(new Date().toISOString());
  const ontem = diaChave(new Date(Date.now() - 86_400_000).toISOString());
  const d = diaChave(iso);
  if (d === hoje) return "Hoje";
  if (d === ontem) return "Ontem";
  return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ });
}

function telefoneBonito(t: string | null): string {
  if (!t) return "";
  const d = t.replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4);
    const n = d.slice(4);
    return `(${ddd}) ${n.slice(0, n.length - 4)}-${n.slice(-4)}`;
  }
  return t;
}

function iniciais(nome: string | null): string {
  const p = (nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return ((p[0][0] ?? "") + (p.length > 1 ? p[p.length - 1][0] ?? "" : "")).toUpperCase();
}

const CORES = ["bg-emerald-600", "bg-sky-600", "bg-violet-600", "bg-amber-600", "bg-rose-600", "bg-teal-600", "bg-indigo-600"];
function corAvatar(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
}

const PERFIL: Record<Perfil, { rotulo: string; cor: string }> = {
  assinante: { rotulo: "assinante Max", cor: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  aluno: { rotulo: "aluno", cor: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  lead: { rotulo: "lead", cor: "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300" },
  equipe: { rotulo: "equipe", cor: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
};

function Bolha({ m, onImagem }: { m: Msg; onImagem: (u: string) => void }) {
  const doMax = m.s === "m";
  const fundo = doMax
    ? "bg-[#d9fdd3] text-slate-900 dark:bg-[#005c4b] dark:text-zinc-50"
    : "bg-white text-slate-900 dark:bg-[#202c33] dark:text-zinc-100";
  const audio = m.ty === "audio";
  const imagem = m.ty === "image";
  const video = m.ty === "video";
  return (
    <div className={`flex ${doMax ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[80%] rounded-lg px-2.5 py-1.5 text-[14px] leading-snug shadow-sm sm:max-w-[70%] ${fundo}`}>
        {doMax && <div className="mb-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Max</div>}
        {imagem && m.u && (
          <button onClick={() => onImagem(m.u!)} className="mb-1 block cursor-zoom-in" title="Ver em tela cheia">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.u} alt="imagem" loading="lazy" className="max-h-64 max-w-full rounded-md" />
          </button>
        )}
        {imagem && !m.u && <div className="italic opacity-70">📷 imagem</div>}
        {audio && m.u && <audio controls preload="none" src={m.u} className="mb-1 h-9 w-60 max-w-full" />}
        {audio && m.tx && (
          <div className="mb-1 whitespace-pre-wrap text-[13px] opacity-80">
            <span className="text-[11px] font-semibold not-italic opacity-70">Transcrição: </span>
            <span className="italic">“{m.tx}”</span>
          </div>
        )}
        {audio && !m.tx && !m.u && <div className="italic opacity-70">🎤 áudio</div>}
        {video && m.u && <video controls preload="metadata" src={m.u} className="mb-1 max-h-64 max-w-full rounded-md" />}
        {video && !m.u && <div className="italic opacity-70">🎥 vídeo</div>}
        {!audio && !imagem && !video && m.u && (
          <a href={m.u} target="_blank" rel="noreferrer" className="mb-1 block underline">
            📎 {m.nm || "arquivo"}
          </a>
        )}
        {m.arq.map((a) => (
          <div key={a} className="mb-1 rounded-md border border-current/20 px-2 py-1 text-[12px] opacity-80">
            📎 {a}
          </div>
        ))}
        {!audio && m.tx && <div className="whitespace-pre-wrap break-words">{m.tx}</div>}
        {!m.tx && !m.u && !m.arq.length && !audio && !imagem && !video && <div className="italic opacity-60">({m.ty})</div>}
        <div className="mt-0.5 text-right text-[10px] opacity-60">
          {m.ch === "app" && "pelo app · "}
          {hora(m.d)}
        </div>
      </div>
    </div>
  );
}

export function MaxWhatsApp() {
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [sync, setSync] = useState<Sync | null>(null);
  const [carregou, setCarregou] = useState(false);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [ativa, setAtiva] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  // Notas internas pro Max (balão amarelo; o cliente não vê).
  const [notas, setNotas] = useState<{ id: string; lista: Nota[] } | null>(null);
  // Mensagens que alguém da equipe mandou pelo painel (balão com o nome).
  const [envios, setEnvios] = useState<{ id: string; lista: EnvioPainel[] } | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const rolagemRef = useRef<HTMLDivElement>(null);
  const grudadoNoFim = useRef(true);
  const ultimaQtd = useRef(0);

  const carregarLista = useCallback(async () => {
    if (document.hidden) return;
    const res = await fetch("/api/max/whatsapp", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) {
      setErroLista(res ? `erro ${res.status}` : "sem conexão");
      return;
    }
    const j = await res.json();
    setConversas(j.conversas ?? []);
    setSync(j.sync ?? null);
    setErroLista(null);
    setCarregou(true);
    setAtualizadoEm(Date.now());
  }, []);

  const carregarConversa = useCallback(async (id: string) => {
    if (document.hidden) return;
    const res = await fetch(`/api/max/whatsapp?contact=${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const j = (await res.json()) as Detalhe;
    setDetalhe((antes) => (antes && antes.contato.id !== id ? antes : mantemLinks(antes, j)));
    setAtualizadoEm(Date.now());
    const rn = await fetch(`/api/max/notas?contact=${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    if (rn?.ok) {
      const jn = (await rn.json()) as { notas?: Nota[] };
      setNotas({ id, lista: jn.notas ?? [] });
    }
    const re = await fetch(`/api/max/enviar?contact=${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
    if (re?.ok) {
      const je = (await re.json()) as { envios?: EnvioPainel[] };
      setEnvios({ id, lista: je.envios ?? [] });
    }
  }, []);

  useEffect(() => {
    const primeira = setTimeout(carregarLista, 0);
    const t = setInterval(carregarLista, LISTA_MS);
    const relogio = setInterval(() => setAgora(Date.now()), 1000);
    const voltou = () => {
      if (!document.hidden) carregarLista();
    };
    document.addEventListener("visibilitychange", voltou);
    return () => {
      clearTimeout(primeira);
      clearInterval(t);
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", voltou);
    };
  }, [carregarLista]);

  // Link direto pra uma conversa (/whatsapp-max?contato=<id>), usado pela
  // ficha do aluno (/alunos/<id>).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("contato");
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const t = setTimeout(() => setAtiva(id), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!ativa) return;
    const puxar = () => carregarConversa(ativa);
    const primeira = setTimeout(puxar, 0);
    const t = setInterval(puxar, CONVERSA_MS);
    return () => {
      clearTimeout(primeira);
      clearInterval(t);
    };
  }, [ativa, carregarConversa]);

  const notasAtivas = useMemo(() => (notas && notas.id === ativa ? notas.lista : []), [notas, ativa]);
  const enviosAtivos = useMemo(() => (envios && envios.id === ativa ? envios.lista : []), [envios, ativa]);
  const qtdMsgs = (detalhe?.msgs.length ?? 0) + notasAtivas.length + enviosAtivos.length;
  useEffect(() => {
    const el = rolagemRef.current;
    if (!el) return;
    if (qtdMsgs !== ultimaQtd.current && grudadoNoFim.current) el.scrollTop = el.scrollHeight;
    ultimaQtd.current = qtdMsgs;
  }, [qtdMsgs]);

  function abrir(id: string) {
    if (id === ativa) return;
    grudadoNoFim.current = true;
    ultimaQtd.current = -1;
    setDetalhe(null);
    setNotas(null);
    setEnvios(null);
    setAtiva(id);
  }

  const passa = useCallback((c: Conversa, f: Filtro) => {
    if (f === "todas") return true;
    if (f === "app") return !!c.usa_app;
    // Cliente falou por último nos últimos 3 dias (o que é mais velho que isso
    // já esfriou e só polui o filtro).
    if (f === "esperando")
      return (
        c.ultimo_de === "cliente" &&
        c.perfil !== "equipe" &&
        !!c.ultima_em &&
        Date.now() - new Date(c.ultima_em).getTime() < 3 * 86_400_000
      );
    return c.perfil === f;
  }, []);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const digitos = q.replace(/\D/g, "");
    return conversas.filter((c) => {
      if (!passa(c, filtro)) return false;
      if (!q) return true;
      return (
        (c.nome ?? "").toLowerCase().includes(q) ||
        (digitos.length >= 3 && (c.telefone ?? "").includes(digitos)) ||
        (c.ultimo_texto ?? "").toLowerCase().includes(q) ||
        (c.produtos ?? "").toLowerCase().includes(q)
      );
    });
  }, [conversas, busca, filtro, passa]);

  const contagem = useMemo(() => {
    const out = {} as Record<Filtro, number>;
    (["todas", "assinante", "aluno", "lead", "equipe", "app", "esperando"] as Filtro[]).forEach((f) => {
      out[f] = conversas.filter((c) => passa(c, f)).length;
    });
    return out;
  }, [conversas, passa]);

  const ativaResumo = conversas.find((c) => c.contact_id === ativa) ?? null;
  const segundos = atualizadoEm ? Math.max(0, Math.round((agora - atualizadoEm) / 1000)) : null;

  // Espelho atrasado: a última mensagem gravada é velha demais.
  const ultimaSync = sync?.ultima_msg ? new Date(sync.ultima_msg).getTime() : null;
  const atraso = ultimaSync ? agora - ultimaSync : null;
  const atrasado = atraso !== null && atraso > ATRASO_MIN * 60_000;

  const blocos = useMemo(() => {
    const out: (
      | { tipo: "dia"; rotulo: string; key: string }
      | { tipo: "msg"; m: Msg; key: string }
      | { tipo: "nota"; n: Nota; key: string }
      | { tipo: "envio"; e: EnvioPainel; key: string }
    )[] = [];
    // Mensagens e notas na ordem do tempo (a nota entra depois das mensagens
    // do mesmo instante).
    const itens: ({ d: string; m: Msg } | { d: string; n: Nota } | { d: string; e: EnvioPainel })[] = [
      ...(detalhe?.msgs ?? []).map((m) => ({ d: m.d, m })),
      ...notasAtivas.map((n) => ({ d: n.created_at, n })),
      ...enviosAtivos.map((e) => ({ d: e.enviado_em ?? e.created_at, e })),
    ].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : "m" in a ? -1 : "m" in b ? 1 : 0));
    let dia = "";
    itens.forEach((it) => {
      const k = diaChave(it.d);
      if (k !== dia) {
        dia = k;
        out.push({ tipo: "dia", rotulo: rotuloDia(it.d), key: `d-${k}` });
      }
      if ("n" in it) out.push({ tipo: "nota", n: it.n, key: `n-${it.n.id}` });
      else if ("e" in it) out.push({ tipo: "envio", e: it.e, key: `e-${it.e.id}` });
      else out.push({ tipo: "msg", m: it.m, key: it.m.id });
    });
    return out;
  }, [detalhe, notasAtivas, enviosAtivos]);

  const chip = (f: Filtro, label: string) => (
    <button
      onClick={() => setFiltro(f)}
      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
        filtro === f
          ? "bg-emerald-600 text-white"
          : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.07] dark:text-zinc-400 dark:hover:bg-white/15"
      }`}
    >
      {label} {contagem[f] ?? 0}
    </button>
  );

  const nomeAtivo = detalhe?.contato.name || ativaResumo?.nome || telefoneBonito(detalhe?.contato.phone ?? ativaResumo?.telefone ?? null);

  return (
    <div className="space-y-3">
      {sync && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            atrasado
              ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
              : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-surface dark:text-zinc-400"
          }`}
        >
          {ultimaSync ? (
            <>
              {atrasado ? "⚠️ " : ""}Última mensagem sincronizada: <b>{dataHora(sync.ultima_msg!)}</b> ({haQuanto(atraso!)})
              {sync.ultima_whatsapp && <> · WhatsApp até {dataHora(sync.ultima_whatsapp)}</>}
              {sync.ultima_app && <> · app até {dataHora(sync.ultima_app)}</>}
              {atrasado && <> · o espelho está atrasado: o que o Max conversou depois disso ainda não aparece aqui.</>}
            </>
          ) : (
            "Sem mensagens no espelho ainda."
          )}
        </div>
      )}

      <div className="grid gap-3 lg:h-[calc(100vh-240px)] lg:grid-cols-[360px_1fr]">
        {ampliada && <Lightbox src={ampliada} onFechar={() => setAmpliada(null)} />}

        {/* Lista */}
        <div
          className={`${ativa ? "hidden lg:flex" : "flex"} h-[calc(100vh-220px)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-surface lg:h-full`}
        >
          <div className="space-y-2 border-b border-slate-200 p-3 dark:border-white/10">
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome, telefone ou mensagem"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-zinc-100"
            />
            <div className="flex flex-wrap gap-1.5">
              {chip("todas", "Todas")}
              {chip("assinante", "Assinantes Max")}
              {chip("aluno", "Alunos")}
              {chip("lead", "Leads")}
              {chip("esperando", "Esperando o Max")}
              {chip("app", "Pelo app")}
              {chip("equipe", "Equipe")}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!carregou && !erroLista && <p className="px-3 py-6 text-sm text-slate-500 dark:text-zinc-400">Carregando…</p>}
            {erroLista && !carregou && (
              <p className="px-3 py-6 text-sm text-rose-600 dark:text-rose-400">Não consegui carregar ({erroLista}). Tento de novo em instantes.</p>
            )}
            {carregou && visiveis.length === 0 && (
              <p className="px-3 py-6 text-sm text-slate-500 dark:text-zinc-400">Nenhuma conversa aqui.</p>
            )}
            {visiveis.map((c) => (
              <button
                key={c.contact_id}
                onClick={() => abrir(c.contact_id)}
                className={`flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2.5 text-left hover:bg-slate-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03] ${
                  ativa === c.contact_id ? "bg-slate-100 dark:bg-white/[0.06]" : ""
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${corAvatar(c.contact_id)}`}
                >
                  {iniciais(c.nome)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      {c.nome || telefoneBonito(c.telefone)}
                    </span>
                    <span
                      className={`shrink-0 text-[10px] ${
                        c.ultimo_de === "cliente" ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"
                      }`}
                    >
                      {quando(c.ultima_em)}
                    </span>
                  </div>
                  <div className="truncate text-xs text-slate-500 dark:text-zinc-400">
                    {c.ultimo_de === "max" && <span className="text-emerald-700 dark:text-emerald-400">Max: </span>}
                    {c.ultimo_texto}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span className={`rounded px-1 text-[10px] font-semibold ${PERFIL[c.perfil]?.cor ?? PERFIL.lead.cor}`}>
                      {PERFIL[c.perfil]?.rotulo ?? c.perfil}
                    </span>
                    {c.produtos && (
                      <span className="truncate rounded bg-amber-50 px-1 text-[10px] text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                        {c.produtos}
                      </span>
                    )}
                    {c.usa_app && (
                      <span className="rounded bg-indigo-100 px-1 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                        app
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400 dark:text-zinc-500">{c.total} msg</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Conversa */}
        <div
          className={`${ativa ? "flex" : "hidden lg:flex"} h-[calc(100vh-220px)] flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 lg:h-full`}
        >
          {!ativa ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-[#f0f2f5] p-6 text-center text-sm text-slate-500 dark:bg-[#0b141a] dark:text-zinc-400">
              <div className="text-4xl">🤖</div>
              <p>Escolha uma conversa à esquerda.</p>
              <p className="text-xs opacity-70">
                {segundos !== null ? `Atualizado há ${segundos}s` : "Conectando…"}
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-slate-200 bg-[#f0f2f5] px-3 py-2 dark:border-white/10 dark:bg-[#202c33]">
                <button
                  onClick={() => setAtiva(null)}
                  className="rounded-md px-1.5 py-1 text-lg text-slate-600 hover:bg-black/5 dark:text-zinc-300 lg:hidden"
                  aria-label="Voltar pra lista"
                >
                  ←
                </button>
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${corAvatar(ativa)}`}
                >
                  {iniciais(detalhe?.contato.name ?? ativaResumo?.nome ?? null)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{nomeAtivo}</div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                    {telefoneBonito(detalhe?.contato.phone ?? ativaResumo?.telefone ?? null)}
                    {ativaResumo && ` · ${PERFIL[ativaResumo.perfil]?.rotulo ?? ativaResumo.perfil}`}
                    {ativaResumo?.produtos && ` · ${ativaResumo.produtos}`}
                    {detalhe && ` · ${detalhe.msgs.length} mensagens`}
                  </div>
                </div>
                <div className="hidden shrink-0 text-[10px] text-slate-400 dark:text-zinc-500 sm:block">
                  {segundos !== null ? `há ${segundos}s` : ""}
                </div>
              </div>

              <div
                ref={rolagemRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  grudadoNoFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                }}
                className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-[#efeae2] px-3 py-3 dark:bg-[#0b141a] sm:px-6"
              >
                {!detalhe && <p className="py-6 text-center text-sm text-slate-500 dark:text-zinc-400">Carregando conversa…</p>}
                {detalhe?.cortada && (
                  <p className="py-1 text-center text-[11px] text-slate-500 dark:text-zinc-400">Mostrando as últimas 3.000 mensagens.</p>
                )}
                {blocos.map((b) =>
                  b.tipo === "dia" ? (
                    <div key={b.key} className="sticky top-0 z-10 my-2 flex justify-center">
                      <span className="rounded-md bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shadow-sm dark:bg-[#182229] dark:text-zinc-400">
                        {b.rotulo}
                      </span>
                    </div>
                  ) : b.tipo === "nota" ? (
                    <BolhaNota key={b.key} n={b.n} />
                  ) : b.tipo === "envio" ? (
                    <BolhaEnvio key={b.key} e={b.e} />
                  ) : (
                    <Bolha key={b.key} m={b.m} onImagem={setAmpliada} />
                  )
                )}
              </div>

              <div className="border-t border-slate-200 bg-[#f0f2f5] px-3 pt-2 dark:border-white/10 dark:bg-[#202c33]">
                <CaixaNota
                  key={ativa}
                  contactId={ativa}
                  onEnviada={(n) => {
                    if (!ativa) return;
                    grudadoNoFim.current = true;
                    setNotas((antes) => ({ id: ativa, lista: [...(antes && antes.id === ativa ? antes.lista : []), n] }));
                  }}
                />
              </div>
              <div className="bg-[#f0f2f5] px-3 pt-2 dark:bg-[#202c33]">
                <CaixaEnvio
                  key={ativa}
                  api="/api/max/enviar"
                  modelosApi="/api/max/modelos"
                  agente="Max"
                  contactId={ativa}
                  nomeCliente={nomeAtivo || "o cliente"}
                  onEnviado={(e) => {
                    if (!ativa) return;
                    grudadoNoFim.current = true;
                    setEnvios((antes) => {
                      const lista = (antes && antes.id === ativa ? antes.lista : []).filter((x) => x.id !== e.id);
                      return { id: ativa, lista: [...lista, e] };
                    });
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 bg-[#f0f2f5] px-3 py-2 text-[11px] text-slate-500 dark:bg-[#202c33] dark:text-zinc-400">
                <span>
                  Quem responde o cliente é o Max; a nota amarela é interna; o que você manda pela caixa sai pelo número do Max.
                  {detalhe?.escondidas ? ` ${detalhe.escondidas} registro(s) interno(s) do agente escondido(s).` : ""}
                </span>
                <span className="flex items-center gap-1">
                  <span className={`inline-block h-2 w-2 rounded-full ${atrasado ? "bg-amber-500" : "animate-pulse bg-emerald-500"}`} />{" "}
                  {atrasado ? "espelho atrasado" : "ao vivo"}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
