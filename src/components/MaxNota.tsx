"use client";

import { teclaEnvio } from "@/components/PainelEnvio";
import { useState } from "react";

// Nota pro agente (WhatsApp do Max e WhatsApp do Téo): balão amarelo interno
// na conversa e a caixa pra escrever. O cliente nunca vê nada disto. Quem
// entrega a nota pro Max é a ponte do número novo na VPS dele (max_notas); pro
// Téo, o próprio sync do Téo no painel (teo_notas).

export type TipoNota = "agir" | "contexto" | "elogio" | "correcao";
export type Agente = "max" | "teo";

const AGENTES: Record<Agente, { nome: string; rota: string }> = {
  max: { nome: "Max", rota: "/api/max/notas" },
  teo: { nome: "Téo", rota: "/api/teo/notas" },
};

export interface Nota {
  id: string;
  tipo: TipoNota;
  texto: string;
  autor: string;
  status: "pendente" | "processando" | "entregue" | "respondido" | "fora_janela" | "bloqueado" | "erro";
  detalhe: string | null;
  resposta: string | null;
  created_at: string;
  entregue_em: string | null;
  respondido_em: string | null;
}

type InfoTipo = { rotulo: string; icone: string; ajuda: string };

export const TIPOS_NOTA: Record<TipoNota, InfoTipo> = {
  agir: {
    rotulo: "Agir agora",
    icone: "⚡",
    ajuda: "O Max lê e manda a próxima mensagem pro cliente seguindo a nota (só dentro de 24 h da última mensagem do cliente).",
  },
  contexto: {
    rotulo: "Contexto",
    icone: "📌",
    ajuda: "O Max só guarda pra usar nas próximas respostas. Não manda nada agora.",
  },
  elogio: {
    rotulo: "Elogio",
    icone: "👏",
    ajuda: "O Max guarda como aprendizado e repete o acerto em todas as conversas. Não manda nada pro cliente.",
  },
  correcao: {
    rotulo: "Correção",
    icone: "✋",
    ajuda: "O Max guarda como aprendizado e muda o jeito em todas as conversas. Nunca gera mensagem pro cliente sozinha.",
  },
};

// O Téo roda no próprio painel (sync de 1 min) e fala com lead, não cliente.
const TIPOS_NOTA_TEO: Record<TipoNota, InfoTipo> = {
  agir: {
    rotulo: "Agir agora",
    icone: "⚡",
    ajuda:
      "Na próxima rodada (até ~1 min) o Téo lê a conversa e manda a próxima mensagem pro lead seguindo a nota. Só com a janela de 24 h aberta e com a conversa com o Téo (não com o time).",
  },
  contexto: {
    rotulo: "Contexto",
    icone: "📌",
    ajuda: "O Téo usa nas próximas respostas desta conversa. Não manda nada agora.",
  },
  elogio: {
    rotulo: "Elogio",
    icone: "👏",
    ajuda: "Vira regra permanente do Téo (com data e exemplo) e vale em todas as conversas. Não manda nada pro lead.",
  },
  correcao: {
    rotulo: "Correção",
    icone: "✋",
    ajuda: "Vira regra permanente do Téo (com data e exemplo) e muda o jeito em todas as conversas. Nunca gera mensagem pro lead sozinha.",
  },
};

function tiposDo(agente: Agente): Record<TipoNota, InfoTipo> {
  return agente === "teo" ? TIPOS_NOTA_TEO : TIPOS_NOTA;
}

function statusDo(agente: Agente): Record<Nota["status"], { rotulo: string; cor: string }> {
  const nome = AGENTES[agente].nome;
  const quem = agente === "teo" ? "lead" : "cliente";
  return {
    pendente: { rotulo: `⏳ aguardando o ${nome}`, cor: "text-amber-700 dark:text-amber-300" },
    processando: { rotulo: `⏳ o ${nome} está lendo`, cor: "text-amber-700 dark:text-amber-300" },
    entregue: { rotulo: `✓ entregue ao ${nome}`, cor: "text-emerald-700 dark:text-emerald-300" },
    respondido: { rotulo: `✓✓ o ${nome} respondeu o ${quem}`, cor: "text-emerald-700 dark:text-emerald-300" },
    fora_janela: { rotulo: "⚠️ fora da janela de 24 h", cor: "text-rose-700 dark:text-rose-300" },
    bloqueado: { rotulo: `⛔ o ${nome} não pode agir aqui`, cor: "text-rose-700 dark:text-rose-300" },
    erro: { rotulo: "⚠️ não entregue", cor: "text-rose-700 dark:text-rose-300" },
  };
}

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

function quem(email: string): string {
  const e = email.toLowerCase();
  if (e === "luis.imperator@gmail.com" || e === "fernando@heavydrops.com.br") return "Fernando";
  return email.split("@")[0];
}

export function BolhaNota({ n, agente = "max" }: { n: Nota; agente?: Agente }) {
  const tipos = tiposDo(agente);
  const status = statusDo(agente);
  const t = tipos[n.tipo] ?? tipos.contexto;
  const st = status[n.status] ?? status.pendente;
  return (
    <div className="flex justify-center">
      <div className="w-full max-w-[85%] rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-[13px] leading-snug text-amber-950 shadow-sm dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-50 sm:max-w-[75%]">
        <div className="mb-0.5 flex flex-wrap items-baseline justify-between gap-x-2 text-[11px] font-semibold">
          <span>
            🔒 Nota pro {AGENTES[agente].nome} · {t.icone} {t.rotulo}
          </span>
          <span className="font-normal opacity-70">
            {quem(n.autor)} · {hora(n.created_at)}
          </span>
        </div>
        <div className="whitespace-pre-wrap break-words">{n.texto}</div>
        <div className={`mt-1 text-[11px] font-medium ${st.cor}`}>
          {st.rotulo}
          {n.detalhe ? ` · ${n.detalhe}` : ""}
        </div>
        {n.resposta && n.status === "respondido" && (
          <div className="mt-1 whitespace-pre-wrap break-words border-l-2 border-amber-400/60 pl-2 text-[12px] opacity-80">
            Mandou: {n.resposta}
          </div>
        )}
        <div className="mt-0.5 text-[10px] opacity-60">Interno: o {agente === "teo" ? "lead" : "cliente"} não vê.</div>
      </div>
    </div>
  );
}

export function CaixaNota({
  contactId,
  onEnviada,
  agente = "max",
}: {
  contactId: string;
  onEnviada: (n: Nota) => void;
  agente?: Agente;
}) {
  const nome = AGENTES[agente].nome;
  const tipos = tiposDo(agente);
  const [aberta, setAberta] = useState(false);
  const [tipo, setTipo] = useState<TipoNota>("contexto");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar() {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    setErro(null);
    const res = await fetch(AGENTES[agente].rota, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact: contactId, tipo, texto: t }),
    }).catch(() => null);
    setEnviando(false);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !j.nota) {
      setErro(j.error ?? (res ? `erro ${res.status}` : "sem conexão"));
      return;
    }
    onEnviada(j.nota as Nota);
    setTexto("");
    setAberta(false);
  }

  if (!aberta) {
    return (
      <button
        onClick={() => setAberta(true)}
        className="w-full rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-1.5 text-left text-[12px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-200 dark:hover:bg-amber-400/20"
      >
        🔒 Nota pro {nome} (interna, o {agente === "teo" ? "lead" : "cliente"} não vê)
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-2 dark:border-amber-400/30 dark:bg-amber-400/10">
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(tipos) as TipoNota[]).map((k) => (
          <button
            key={k}
            onClick={() => setTipo(k)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              tipo === k
                ? "bg-amber-500 text-white"
                : "bg-white text-amber-800 hover:bg-amber-100 dark:bg-white/10 dark:text-amber-200 dark:hover:bg-white/20"
            }`}
          >
            {tipos[k].icone} {tipos[k].rotulo}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-amber-900/80 dark:text-amber-100/80">{tipos[tipo].ajuda}</p>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => teclaEnvio(e, setTexto, enviar)}
        rows={3}
        maxLength={4000}
        autoFocus
        placeholder={
          tipo === "agir"
            ? "Ex.: manda pra ela o link do A5E no boleto parcelado e pergunta se ficou alguma dúvida"
            : tipo === "contexto"
              ? "Ex.: ele já é aluno do Gigantes, comprou pelo Rômulo no evento"
              : tipo === "elogio"
                ? "Ex.: ótimo ter feito a análise antes de falar de preço"
                : "Ex.: não ofereça o Max IA pra quem já é aluno"
        }
        className="w-full resize-y rounded-md border border-amber-300 bg-white px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-amber-400/30 dark:bg-[#111b21] dark:text-zinc-100"
      />
      {erro && <p className="text-[11px] text-rose-600 dark:text-rose-400">Não gravou: {erro}</p>}
      <div className="flex items-center justify-end gap-2">
        <button
          onClick={() => {
            setAberta(false);
            setErro(null);
          }}
          className="rounded-md px-2.5 py-1 text-[12px] text-slate-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
        >
          Cancelar
        </button>
        <button
          onClick={enviar}
          disabled={!texto.trim() || enviando}
          className="rounded-md bg-amber-500 px-3 py-1 text-[12px] font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
        >
          {enviando ? "Gravando…" : `Mandar nota pro ${nome}`}
        </button>
      </div>
    </div>
  );
}
