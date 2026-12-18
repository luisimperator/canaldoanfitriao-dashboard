"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { brl, shortDate } from "@/lib/format";
import { cambioFmt, usd, type InvoicePatrocinio, type PatrocinioRecebido } from "@/lib/patrocinio";

// Cadastro e baixa das invoices de patrocínio em dólar (/financeiro/patrocinios).
// Grava em provisao_entradas_previstas via /api/financeiro/patrocinios; a conta
// (data prevista, câmbio do dia, baixa automática pelo resgate) é a da RPC
// patrocinio_a_receber() — a mesma que a provisão e a distribuição somam.

const field =
  "rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 px-2.5 py-1.5 text-sm text-slate-900 dark:text-zinc-100";
const botao =
  "rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50";
const botaoLeve =
  "rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50";

// Prazo padrão de cada contrato: PriceLabs paga em até 15 dias da invoice,
// Guesty em até 30 dias da publicação e da aprovação.
const PRAZO_PADRAO: Record<string, number> = { pricelabs: 15, guesty: 30 };

/** "6.600", "6.600,50", "6600.50" ou "6600" → número. */
function parseValor(raw: string): number {
  const s = raw.trim().replace(/\s|US\$|R\$/g, "");
  if (s.includes(",")) return Number(s.replace(/\./g, "").replace(",", "."));
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
  return Number(s);
}

function somaDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Sábado e domingo passam pra segunda (mesma regra do dia_util no banco). */
function diaUtil(iso: string): string {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return dow === 6 ? somaDias(iso, 2) : dow === 0 ? somaDias(iso, 1) : iso;
}

async function enviar(method: string, url: string, body?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return null;
    const j = await res.json().catch(() => ({}));
    return j.error ?? `Erro ${res.status}`;
  } catch {
    return "Falha de rede";
  }
}

export function CadastroInvoice({ cambio, hoje }: { cambio: number; hoje: string }) {
  const router = useRouter();
  const vazio = {
    cliente: "",
    invoice: "",
    valorUsd: "",
    dataEnvio: hoje,
    modo: "prazo" as "prazo" | "data",
    prazoDias: "15",
    dataInformada: "",
  };
  const [form, setForm] = useState(vazio);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const valor = parseValor(form.valorUsd);
  const prazo = Number(form.prazoDias);
  const prevista =
    form.modo === "data"
      ? form.dataInformada
        ? diaUtil(form.dataInformada)
        : null
      : form.dataEnvio && Number.isInteger(prazo) && prazo >= 0
        ? diaUtil(somaDias(form.dataEnvio, prazo))
        : null;

  function mudaCliente(cliente: string) {
    const padrao = PRAZO_PADRAO[cliente.trim().toLowerCase()];
    setForm((f) => ({ ...f, cliente, prazoDias: padrao != null ? String(padrao) : f.prazoDias }));
  }

  async function salvar() {
    setBusy(true);
    setErr(null);
    setOk(null);
    const e = await enviar("POST", "/api/financeiro/patrocinios", {
      cliente: form.cliente,
      invoice: form.invoice,
      valorUsd: valor,
      dataEnvio: form.dataEnvio,
      prazoDias: form.modo === "prazo" ? prazo : null,
      dataInformada: form.modo === "data" ? form.dataInformada : null,
    });
    setBusy(false);
    if (e) {
      setErr(e);
      return;
    }
    setOk(`${form.invoice} cadastrada. Já entra na provisão e na distribuição.`);
    setForm({ ...vazio, cliente: form.cliente, prazoDias: form.prazoDias });
    router.refresh();
  }

  const rotulo = "mb-1 block text-[11px] font-medium text-slate-500 dark:text-zinc-400";

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className={rotulo}>Cliente</span>
          <input
            className={`${field} w-full`}
            list="patrocinio-clientes"
            placeholder="PriceLabs"
            value={form.cliente}
            onChange={(e) => mudaCliente(e.target.value)}
          />
          <datalist id="patrocinio-clientes">
            <option value="PriceLabs" />
            <option value="Guesty" />
          </datalist>
        </label>
        <label className="block">
          <span className={rotulo}>Número da invoice</span>
          <input
            className={`${field} w-full`}
            placeholder="12M-004"
            value={form.invoice}
            onChange={(e) => setForm((f) => ({ ...f, invoice: e.target.value }))}
          />
        </label>
        <label className="block">
          <span className={rotulo}>Valor (US$)</span>
          <input
            className={`${field} w-full`}
            inputMode="decimal"
            placeholder="6.600"
            value={form.valorUsd}
            onChange={(e) => setForm((f) => ({ ...f, valorUsd: e.target.value }))}
          />
        </label>
        <label className="block">
          <span className={rotulo}>Data do e-mail de envio</span>
          <input
            className={`${field} w-full`}
            type="date"
            value={form.dataEnvio}
            onChange={(e) => setForm((f) => ({ ...f, dataEnvio: e.target.value }))}
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-700 dark:text-zinc-300">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="modo"
            checked={form.modo === "prazo"}
            onChange={() => setForm((f) => ({ ...f, modo: "prazo" }))}
          />
          Prazo do contrato
          <input
            className={`${field} w-20`}
            inputMode="numeric"
            value={form.prazoDias}
            disabled={form.modo !== "prazo"}
            onChange={(e) => setForm((f) => ({ ...f, prazoDias: e.target.value }))}
          />
          dias
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="modo"
            checked={form.modo === "data"}
            onChange={() => setForm((f) => ({ ...f, modo: "data" }))}
          />
          O cliente informou a data
          <input
            className={`${field} w-40`}
            type="date"
            value={form.dataInformada}
            disabled={form.modo !== "data"}
            onChange={(e) => setForm((f) => ({ ...f, dataInformada: e.target.value }))}
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={botao} disabled={busy} onClick={salvar}>
          {busy ? "Salvando…" : "Cadastrar invoice"}
        </button>
        {prevista && Number.isFinite(valor) && valor > 0 && (
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Prevista pra {shortDate(prevista)} · ≈ {brl(valor * cambio)} no câmbio de hoje (
            {cambioFmt(cambio)})
          </span>
        )}
      </div>
      {err && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{err}</p>}
      {ok && <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">{ok}</p>}
    </div>
  );
}

export function InvoicesAbertas({
  invoices,
  resgates,
  hoje,
}: {
  invoices: InvoicePatrocinio[];
  resgates: { dia: string; valor: number }[];
  hoje: string;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState<number | null>(null);
  const [baixa, setBaixa] = useState({ recebidoEm: hoje, recebidoBrl: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function abrir(i: InvoicePatrocinio) {
    // sugestão: o resgate mais recente depois do envio; senão, a projeção
    const r = resgates.find((x) => x.dia >= i.dataEnvio);
    setBaixa({
      recebidoEm: r?.dia ?? hoje,
      recebidoBrl: (r?.valor ?? i.valorBrl).toFixed(2).replace(".", ","),
    });
    setErr(null);
    setAberta(i.id);
  }

  async function marcar(id: number) {
    setBusy(true);
    setErr(null);
    const e = await enviar("PATCH", "/api/financeiro/patrocinios", {
      id,
      recebidoEm: baixa.recebidoEm,
      recebidoBrl: parseValor(baixa.recebidoBrl),
    });
    setBusy(false);
    if (e) {
      setErr(e);
      return;
    }
    setAberta(null);
    router.refresh();
  }

  async function excluir(i: InvoicePatrocinio) {
    if (!window.confirm(`Apagar a ${i.invoice}? Ela sai da provisão e da distribuição.`)) return;
    setBusy(true);
    const e = await enviar("DELETE", `/api/financeiro/patrocinios?id=${i.id}`);
    setBusy(false);
    if (e) {
      setErr(e);
      return;
    }
    router.refresh();
  }

  if (invoices.length === 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        Nenhuma invoice em aberto. Cadastre abaixo assim que o e-mail da invoice sair.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {invoices.map((i) => {
        const coberta = i.aReceber === 0 && i.abatido > 0;
        return (
          <div
            key={i.id}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] px-4 py-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  {i.invoice} · {i.cliente} · {usd(i.valorUsd)}
                </div>
                <div className="text-xs text-slate-500 dark:text-zinc-400">
                  enviada {shortDate(i.dataEnvio)} ·{" "}
                  {i.dataInformada
                    ? `data informada pelo cliente: ${shortDate(i.dataPrevista)}`
                    : `prevista ${shortDate(i.dataPrevista)} (${i.prazoDias ?? 0} dias)`}
                  {i.dia !== i.dataPrevista && !coberta && (
                    <>
                      {" "}·{" "}
                      <span className="rounded bg-amber-100 dark:bg-amber-500/15 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                        atrasada — conta pra {shortDate(i.dia)}
                      </span>
                    </>
                  )}
                  {coberta && (
                    <>
                      {" "}·{" "}
                      <span className="rounded bg-emerald-100 dark:bg-emerald-500/15 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                        resgate já caiu no Inter — dê baixa
                      </span>
                    </>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                  câmbio {cambioFmt(i.cambio)} · {brl(i.valorBrl)}
                  {i.abatido > 0 && !coberta && <> · já caiu {brl(i.abatido)}</>}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  + {brl(i.aReceber)}
                </span>
                <button className={botaoLeve} disabled={busy} onClick={() => abrir(i)}>
                  Marcar como recebida
                </button>
                <button
                  onClick={() => excluir(i)}
                  disabled={busy}
                  title="Apagar (cadastro errado)"
                  className="text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50"
                >
                  ✕
                </button>
              </div>
            </div>

            {aberta === i.id && (
              <div className="mt-3 rounded-lg border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-500/[0.06] p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                      Caiu no Inter em
                    </span>
                    <input
                      className={`${field} w-40`}
                      type="date"
                      value={baixa.recebidoEm}
                      onChange={(e) => setBaixa((b) => ({ ...b, recebidoEm: e.target.value }))}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                      Valor do resgate (R$)
                    </span>
                    <input
                      className={`${field} w-36`}
                      inputMode="decimal"
                      value={baixa.recebidoBrl}
                      onChange={(e) => setBaixa((b) => ({ ...b, recebidoBrl: e.target.value }))}
                    />
                  </label>
                  <button className={botao} disabled={busy} onClick={() => marcar(i.id)}>
                    {busy ? "Salvando…" : "Confirmar"}
                  </button>
                  <button className={botaoLeve} disabled={busy} onClick={() => setAberta(null)}>
                    Cancelar
                  </button>
                </div>
                {resgates.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                    Resgates da conta global no extrato:
                    {resgates.map((r) => (
                      <button
                        key={`${r.dia}-${r.valor}`}
                        className="rounded border border-slate-300 dark:border-white/15 px-1.5 py-0.5 tabular-nums hover:bg-white dark:hover:bg-white/5"
                        onClick={() =>
                          setBaixa({
                            recebidoEm: r.dia,
                            recebidoBrl: r.valor.toFixed(2).replace(".", ","),
                          })
                        }
                      >
                        {shortDate(r.dia)} · {brl(r.valor)}
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-[11px] text-slate-500 dark:text-zinc-400">
                  Use o valor bruto do &ldquo;Resgate — Global Account&rdquo; (antes do IOF). Ele
                  vira o deságio do câmbio das próximas invoices.
                </p>
              </div>
            )}
          </div>
        );
      })}
      {err && <p className="text-sm text-rose-600 dark:text-rose-400">{err}</p>}
    </div>
  );
}

export function InvoicesRecebidas({ recebidas }: { recebidas: PatrocinioRecebido[] }) {
  if (recebidas.length === 0) return null;
  return (
    <div className="space-y-1.5">
      {recebidas.map((r) => (
        <div
          key={r.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-white/[0.015] px-4 py-2 text-sm"
        >
          <span className="text-slate-600 dark:text-zinc-300">
            {r.invoice} · {r.cliente} · {usd(r.valorUsd)} · enviada {shortDate(r.dataEnvio)}
          </span>
          <span className="tabular-nums text-slate-500 dark:text-zinc-400">
            {r.recebidoEm ? `caiu ${shortDate(r.recebidoEm)}` : "recebida"}
            {r.recebidoBrl != null && (
              <>
                {" "}· {brl(r.recebidoBrl)}
                {r.valorUsd > 0 && <> · câmbio {cambioFmt(r.recebidoBrl / r.valorUsd)}</>}
              </>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
