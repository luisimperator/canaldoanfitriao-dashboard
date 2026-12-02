"use client";

import { useCallback, useEffect, useState } from "react";
import type { EnvioPainel } from "@/lib/painel-envio";

export type { EnvioPainel };

// Envio direto pelo painel (WhatsApp do Max e do Téo): a caixa pra escrever
// e o balão da mensagem que alguém da equipe mandou, com o nome de quem mandou.
// A rota (api) responde GET ?contact=ID&janela=1 → {janela} e POST {contact, texto}.

// Enter envia; Ctrl+Enter (ou Shift+Enter) quebra a linha (Fernando, 02/12).
export function teclaEnvio(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  setTexto: (t: string) => void,
  enviar: () => void
) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey || e.shiftKey) {
    const el = e.currentTarget;
    const ini = el.selectionStart ?? el.value.length;
    const fim = el.selectionEnd ?? ini;
    const novo = el.value.slice(0, ini) + "\n" + el.value.slice(fim);
    setTexto(novo);
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = ini + 1;
    });
    return;
  }
  enviar();
}

const TZ = "America/Sao_Paulo";
function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
}

const STATUS: Record<EnvioPainel["status"], { rotulo: string; cor: string }> = {
  enviando: { rotulo: "⏳ enviando", cor: "opacity-70" },
  enviado: {
    rotulo: "✓ enviado",
    cor: "text-emerald-700 dark:text-emerald-300",
  },
  fora_janela: {
    rotulo: "⚠️ não saiu: fora da janela de 24 h",
    cor: "text-rose-700 dark:text-rose-300",
  },
  erro: { rotulo: "⚠️ não saiu", cor: "text-rose-700 dark:text-rose-300" },
};

export function BolhaEnvio({ e }: { e: EnvioPainel }) {
  const st = STATUS[e.status] ?? STATUS.erro;
  const falhou = e.status === "erro" || e.status === "fora_janela";
  return (
    <div className="flex justify-end">
      <div
        className={`max-w-[80%] rounded-lg px-2.5 py-1.5 text-[14px] leading-snug shadow-sm sm:max-w-[70%] ${
          falhou
            ? "border border-rose-300 bg-rose-50 text-slate-900 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-zinc-100"
            : "bg-[#d9fdd3] text-slate-900 dark:bg-[#005c4b] dark:text-zinc-50"
        }`}
      >
        <div className="mb-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
          {e.autor_nome} <span className="font-normal opacity-70">· pelo painel</span>
        </div>
        <div className="whitespace-pre-wrap break-words">{e.texto}</div>
        <div className={`mt-0.5 text-right text-[10px] ${st.cor}`}>
          {st.rotulo}
          {e.detalhe && falhou ? ` · ${e.detalhe}` : ""} · {hora(e.enviado_em ?? e.created_at)}
        </div>
      </div>
    </div>
  );
}

interface Modelo {
  nome: string;
  idioma: string;
  texto: string;
  variaveis: number;
}

interface Janela {
  aberta: boolean;
  ultima: string | null;
  erro?: string;
  motivo?: string; // bloqueio que não é a janela (ex.: Téo com conversa com humano)
}

export function CaixaEnvio({
  api,
  contactId,
  nomeCliente,
  agente,
  onEnviado,
  modelosApi,
}: {
  api: string;
  contactId: string;
  nomeCliente: string;
  agente: string;
  onEnviado: (e: EnvioPainel) => void;
  /** Rota dos modelos (janela fechada). Sem ela, fora da janela não sai nada. */
  modelosApi?: string;
}) {
  const [texto, setTexto] = useState("");
  const [janela, setJanela] = useState<Janela | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [modelo, setModelo] = useState("");
  const [erroModelos, setErroModelos] = useState<string | null>(null);

  const verJanela = useCallback(async () => {
    if (document.hidden) return;
    const res = await fetch(`${api}?contact=${encodeURIComponent(contactId)}&janela=1`, { cache: "no-store" }).catch(
      () => null
    );
    if (!res?.ok) {
      setJanela({
        aberta: false,
        ultima: null,
        erro: res ? `erro ${res.status}` : "sem conexão",
      });
      return;
    }
    const j = (await res.json()) as { janela?: Janela };
    setJanela(j.janela ?? { aberta: false, ultima: null });
  }, [api, contactId]);

  useEffect(() => {
    const primeira = setTimeout(verJanela, 0);
    const t = setInterval(verJanela, 30_000);
    return () => {
      clearTimeout(primeira);
      clearInterval(t);
    };
  }, [verJanela]);

  const fechada = !!janela && !janela.aberta && !janela.erro && !janela.motivo;
  useEffect(() => {
    if (!modelosApi || !fechada || modelos) return;
    let vivo = true;
    fetch(modelosApi, { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as {
          modelos?: Modelo[];
          error?: string;
        };
        if (!vivo) return;
        if (r.ok) {
          setModelos(j.modelos ?? []);
          if (j.modelos?.[0]) setModelo(j.modelos[0].nome);
        } else setErroModelos(j.error ?? `erro ${r.status}`);
      })
      .catch(() => vivo && setErroModelos("sem conexão"));
    return () => {
      vivo = false;
    };
  }, [modelosApi, fechada, modelos]);

  const escolhido = modelos?.find((m) => m.nome === modelo) ?? null;
  const primeiro = (nomeCliente.trim().split(/\s+/)[0] || "").replace(/^./, (c) => c.toUpperCase());
  const previa = escolhido ? escolhido.texto.replace(/\{\{1\}\}/g, primeiro || "…") : "";

  async function enviarModelo() {
    if (!modelosApi || !escolhido || enviando) return;
    setEnviando(true);
    setErro(null);
    const res = await fetch(modelosApi, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contact: contactId,
        modelo: escolhido.nome,
        idioma: escolhido.idioma,
      }),
    }).catch(() => null);
    setEnviando(false);
    setConfirmando(false);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (j.envio) onEnviado(j.envio as EnvioPainel);
    if (res?.ok && j.envio?.status === "enviado") return;
    setErro(j.envio?.detalhe ?? j.error ?? (res ? `erro ${res.status}` : "sem conexão"));
  }

  async function enviar() {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    setErro(null);
    const res = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact: contactId, texto: t }),
    }).catch(() => null);
    setEnviando(false);
    setConfirmando(false);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (j.envio) onEnviado(j.envio as EnvioPainel);
    if (res?.ok && j.envio?.status === "enviado") {
      setTexto("");
      return;
    }
    setErro(j.envio?.detalhe ?? j.error ?? (res ? `erro ${res.status}` : "sem conexão"));
    verJanela();
  }

  const aberta = !!janela?.aberta;
  const pode = aberta && !!texto.trim() && !enviando;
  let aviso: string | null = null;
  if (!janela) aviso = "Conferindo a janela de 24 h…";
  else if (janela.motivo) aviso = janela.motivo;
  else if (janela.erro)
    aviso = `Não consegui conferir a janela de 24 h (${janela.erro}). Envio desligado por segurança.`;
  else if (!aberta)
    aviso = `Fora da janela de 24 h: a última mensagem do cliente foi ${janela.ultima ? `em ${janela.ultima}` : "há mais de 24 h (ou nunca)"}. O WhatsApp só deixa mandar texto livre até 24 h depois da última mensagem dele${modelosApi ? ": escolha um modelo abaixo pra retomar." : "; aqui não sai modelo."}`;

  return (
    <div className="space-y-1.5 rounded-lg border border-sky-200 bg-white p-2 dark:border-sky-400/20 dark:bg-[#111b21]">
      <div className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-sky-800 dark:text-sky-200">
        <span>✉️ Mandar direto pro cliente (sai pelo número do {agente}, com o seu nome aqui no painel)</span>
        {janela && !janela.erro && !janela.motivo && (
          <span
            className={`shrink-0 font-normal ${aberta ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}
          >
            {aberta ? "janela 24 h aberta" : "janela fechada"}
          </span>
        )}
      </div>
      {aviso && <p className="text-[11px] text-rose-700 dark:text-rose-300">{aviso}</p>}
      {modelosApi && fechada && (
        <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-2 dark:border-amber-400/20 dark:bg-amber-500/5">
          {erroModelos ? (
            <p className="text-[11px] text-rose-700 dark:text-rose-300">
              Não consegui carregar os modelos ({erroModelos}).
            </p>
          ) : !modelos ? (
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">Carregando modelos…</p>
          ) : modelos.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Nenhum modelo aprovado pra retomar conversa.
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span className="shrink-0 text-[11px] font-semibold text-amber-800 dark:text-amber-200">Modelo</span>
                <select
                  value={modelo}
                  onChange={(e) => {
                    setModelo(e.target.value);
                    setConfirmando(false);
                  }}
                  disabled={enviando}
                  className="min-w-0 flex-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-[12px] text-slate-900 dark:border-amber-400/30 dark:bg-[#202c33] dark:text-zinc-100"
                >
                  {modelos.map((m) => (
                    <option key={m.nome} value={m.nome}>
                      {m.texto.replace(/\{\{1\}\}/g, primeiro || "…").slice(0, 70)}
                      {m.texto.length > 70 ? "…" : ""}
                    </option>
                  ))}
                </select>
              </div>
              {previa && <p className="whitespace-pre-wrap text-[12px] text-slate-800 dark:text-zinc-200">{previa}</p>}
              <div className="flex items-center justify-end gap-2">
                {confirmando ? (
                  <>
                    <span className="text-[12px] font-semibold text-slate-700 dark:text-zinc-200">
                      Enviar o modelo pra {nomeCliente}?
                    </span>
                    <button
                      onClick={() => setConfirmando(false)}
                      disabled={enviando}
                      className="rounded-md px-2.5 py-1 text-[12px] text-slate-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
                    >
                      Voltar
                    </button>
                    <button
                      onClick={enviarModelo}
                      disabled={enviando || !escolhido}
                      className="rounded-md bg-emerald-600 px-3 py-1 text-[12px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {enviando ? "Enviando…" : "Sim, enviar"}
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setConfirmando(true)}
                    disabled={enviando || !escolhido}
                    className="rounded-md bg-emerald-600 px-3 py-1 text-[12px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Enviar modelo
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
      <textarea
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setConfirmando(false);
        }}
        onKeyDown={(e) =>
          teclaEnvio(
            e,
            (t) => {
              setTexto(t);
              setConfirmando(false);
            },
            () => {
              if (pode) enviar();
            }
          )
        }
        rows={2}
        maxLength={4000}
        disabled={!aberta || enviando}
        placeholder={aberta ? `Mensagem pra ${nomeCliente} (Enter envia · Ctrl+Enter quebra linha)` : "Envio desligado"}
        className="w-full resize-y rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 disabled:opacity-50 dark:border-white/10 dark:bg-[#202c33] dark:text-zinc-100"
      />
      {erro && <p className="text-[11px] text-rose-600 dark:text-rose-400">Não saiu: {erro}</p>}
      {!(modelosApi && fechada) && (
        <div className="flex items-center justify-end gap-2">
          {confirmando ? (
            <>
              <span className="text-[12px] font-semibold text-slate-700 dark:text-zinc-200">
                Enviar pra {nomeCliente}?
              </span>
              <button
                onClick={() => setConfirmando(false)}
                disabled={enviando}
                className="rounded-md px-2.5 py-1 text-[12px] text-slate-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
              >
                Voltar
              </button>
              <button
                onClick={enviar}
                disabled={!pode}
                className="rounded-md bg-emerald-600 px-3 py-1 text-[12px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {enviando ? "Enviando…" : "Sim, enviar"}
              </button>
            </>
          ) : (
            <button
              onClick={() => setConfirmando(true)}
              disabled={!pode}
              title={aberta ? "" : "Fora da janela de 24 h"}
              className="rounded-md bg-emerald-600 px-3 py-1 text-[12px] font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Enviar
            </button>
          )}
        </div>
      )}
    </div>
  );
}
