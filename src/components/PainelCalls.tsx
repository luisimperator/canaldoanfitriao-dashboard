"use client";

// Partes do Painel Calls que rodam no navegador: o gráfico por dia (recharts)
// e os botões de corrigir a presença de uma call.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface DiaCalls {
  dia: string;
  rotulo: string;
  compraram: number;
  compradores: { nome: string; valor: number }[];
  aconteceram: number;
  faltas: number;
  semResultado: number;
  agendadas: number;
}

// Cores em globals.css (--calls-*): verde (comprou) × azul × vermelho passam
// no teste de daltonismo na ordem da pilha; cinza = ainda sem resultado;
// agendada = só o contorno. Quem comprou vai escrito em cima da barra quando
// cabe; senão vai o total do dia e os nomes ficam na lista embaixo.
const SERIES = [
  { key: "compraram", nome: "Aconteceram e compraram", cor: "var(--calls-comprou)" },
  { key: "aconteceram", nome: "Aconteceram", cor: "var(--calls-ok)" },
  { key: "faltas", nome: "Faltaram", cor: "var(--calls-falta)" },
  { key: "semResultado", nome: "Sem resultado ainda", cor: "var(--calls-espera)" },
  { key: "agendadas", nome: "Agendadas", cor: "transparent" },
] as const;

function Amostra({ k }: { k: (typeof SERIES)[number]["key"] }) {
  const s = SERIES.find((x) => x.key === k)!;
  return k === "agendadas" ? (
    <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-dashed border-slate-400 dark:border-zinc-500" />
  ) : (
    <span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: s.cor }} />
  );
}

export function LegendaCalls({ mostrarAgendadas }: { mostrarAgendadas: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
      {SERIES.filter((s) => mostrarAgendadas || s.key !== "agendadas").map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <Amostra k={s.key} />
          {s.nome}
        </span>
      ))}
    </div>
  );
}

function DicaDia({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: DiaCalls }[];
}) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  const ok = d.compraram + d.aconteceram;
  const apuradas = ok + d.faltas;
  const linhas = SERIES.filter((s) => d[s.key] > 0);
  return (
    <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface px-3 py-2 text-xs shadow-sm min-w-40">
      <div className="font-semibold text-slate-900 dark:text-zinc-100 mb-1">{d.rotulo}</div>
      {linhas.length === 0 && <div className="text-slate-400 dark:text-zinc-500">Sem calls</div>}
      {linhas.map((s) => (
        <div key={s.key} className="flex items-center justify-between gap-4 text-slate-600 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Amostra k={s.key} />
            {s.nome}
          </span>
          <span className="font-medium tabular-nums text-slate-900 dark:text-zinc-100">{d[s.key]}</span>
        </div>
      ))}
      {d.compradores.length > 0 && (
        <div className="mt-1 pt-1 border-t border-slate-100 dark:border-white/10 text-slate-600 dark:text-zinc-400">
          {d.compradores.map((c, i) => (
            <div key={i} className="flex justify-between gap-4">
              <span>{c.nome}</span>
              <span className="font-semibold tabular-nums" style={{ color: "var(--calls-comprou)" }}>
                {c.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })}
              </span>
            </div>
          ))}
        </div>
      )}
      {apuradas > 0 && (
        <div className="mt-1 pt-1 border-t border-slate-100 dark:border-white/10 text-slate-600 dark:text-zinc-400">
          Comparecimento:{" "}
          <span className="font-semibold text-slate-900 dark:text-zinc-100">
            {Math.round((ok / apuradas) * 100)}%
          </span>{" "}
          ({ok}/{apuradas})
        </div>
      )}
    </div>
  );
}

const curto = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const primeiro = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const rotuloNome = (c: { nome: string; valor: number }) => `${primeiro(c.nome)} · ${curto(c.valor)}`;
const somaDia = (d: DiaCalls) => d.compradores.reduce((s, c) => s + c.valor, 0);

// Largura aproximada do texto em negrito (média por caractere): serve pra
// decidir se o rótulo cabe na fatia do dia sem invadir o vizinho.
const larguraTexto = (s: string, px: number) => s.length * px * 0.55;
const MARGEM = { top: 8, right: 24, bottom: 0, left: -24 };
const EIXO_Y = 60; // largura padrão do YAxis no Recharts

// O que vai escrito em cima da barra de cada dia, do mais completo pro mais
// curto: "nomes" (um por linha), "total" (soma do dia) ou "nada" quando nem
// isso cabe. O que não couber vai na lista embaixo do gráfico.
type Modo = "nomes" | "total" | "nada";

function modosPorDia(data: DiaCalls[], largura: number): Map<string, Modo> {
  const fatia = largura > 0 && data.length ? (largura - EIXO_Y - MARGEM.left - MARGEM.right) / data.length : 0;
  const modos = new Map<string, Modo>();
  for (const d of data) {
    if (!d.compradores.length) continue;
    const maiorNome = Math.max(...d.compradores.map((c) => larguraTexto(rotuloNome(c), 11)));
    if (fatia >= maiorNome + 6) modos.set(d.dia, "nomes");
    else if (fatia >= larguraTexto(curto(somaDia(d)), 10) + 4) modos.set(d.dia, "total");
    else modos.set(d.dia, "nada");
  }
  return modos;
}

// Escreve quem comprou acima da pilha do dia. O rótulo vem na barra verde (a
// de baixo), então calcula o topo da pilha pela altura de 1 call.
function rotuloCompradores(data: DiaCalls[], modos: Map<string, Modo>) {
  // O Recharts pula os rótulos de valor zero, então o índice não serve: o
  // rótulo usa o dia (dataKey="dia") pra achar a linha.
  function Rotulo(props: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) {
    const d = data.find((x) => x.dia === props.value) ?? null;
    const x = Number(props.x ?? 0), y = Number(props.y ?? 0), w = Number(props.width ?? 0), h = Number(props.height ?? 0);
    if (!d || !d.compraram || !h) return null;
    const modo = modos.get(d.dia) ?? "nada";
    if (modo === "nada") return null;
    const porCall = h / d.compraram;
    const total = d.compraram + d.aconteceram + d.faltas + d.semResultado + d.agendadas;
    const topo = y + h - total * porCall;
    const textos = modo === "nomes" ? d.compradores.map(rotuloNome) : [curto(somaDia(d))];
    return (
      <g>
        {textos.map((t, i) => (
          <text
            key={i}
            x={x + w / 2}
            y={topo - 8 - (textos.length - 1 - i) * 14}
            textAnchor="middle"
            fontSize={modo === "nomes" ? 11 : 10}
            fontWeight={700}
            fill="var(--calls-comprou)"
          >
            {t}
          </text>
        ))}
      </g>
    );
  }
  return Rotulo;
}

// Lista de quem comprou, do dia mais recente pro mais antigo: aparece quando
// algum nome não coube em cima da barra (no celular ou em períodos longos).
function ListaCompradores({ data }: { data: DiaCalls[] }) {
  const dias = data.filter((d) => d.compradores.length).reverse();
  const vendas = dias.reduce((s, d) => s + d.compradores.length, 0);
  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer select-none text-slate-500 dark:text-zinc-400">
        Quem comprou em cada dia ({vendas} {vendas === 1 ? "venda" : "vendas"})
      </summary>
      <ul className="mt-2 space-y-1.5">
        {dias.map((d) => (
          <li key={d.dia} className="flex gap-3">
            <span className="w-16 shrink-0 tabular-nums text-slate-500 dark:text-zinc-400">{d.rotulo}</span>
            <span className="text-slate-700 dark:text-zinc-300">
              {d.compradores.map((c, i) => (
                <span key={i} className="whitespace-nowrap">
                  {i > 0 && <span className="text-slate-300 dark:text-zinc-600"> · </span>}
                  {c.nome}{" "}
                  <span className="font-semibold tabular-nums" style={{ color: "var(--calls-comprou)" }}>
                    {brl(c.valor)}
                  </span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function CallsPorDiaChart({ data }: { data: DiaCalls[] }) {
  const [largura, setLargura] = useState(0);
  const modos = modosPorDia(data, largura);
  const linhas = Math.max(
    0,
    ...data.map((d) => {
      const m = modos.get(d.dia);
      return m === "nomes" ? d.compradores.length : m === "total" ? 1 : 0;
    }),
  );
  const faltouNome = [...modos.values()].some((m) => m !== "nomes");
  const temAgendadas = data.some((d) => d.agendadas > 0);
  return (
    <div>
      <div className="mb-3">
        <LegendaCalls mostrarAgendadas={temAgendadas} />
      </div>
      <ResponsiveContainer width="100%" height={240} onResize={(w) => setLargura(w)}>
        <BarChart data={data} margin={{ ...MARGEM, top: MARGEM.top + linhas * 14 }} barCategoryGap="28%">
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} tickLine={false} minTickGap={8} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} tickLine={false} axisLine={false} />
          <Tooltip content={<DicaDia />} cursor={{ fill: "rgba(100,116,139,0.08)" }} />
          <Bar dataKey="compraram" stackId="d" fill="var(--calls-comprou)" maxBarSize={36}>
            <LabelList dataKey="dia" content={rotuloCompradores(data, modos)} />
          </Bar>
          <Bar dataKey="aconteceram" stackId="d" fill="var(--calls-ok)" maxBarSize={36} />
          <Bar dataKey="faltas" stackId="d" fill="var(--calls-falta)" maxBarSize={36} />
          <Bar dataKey="semResultado" stackId="d" fill="var(--calls-espera)" maxBarSize={36} />
          {temAgendadas && (
            <Bar
              dataKey="agendadas"
              stackId="d"
              fill="transparent"
              stroke="#94a3b8"
              strokeDasharray="3 2"
              maxBarSize={36}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
      {faltouNome && <ListaCompradores data={data} />}
    </div>
  );
}

const BTN =
  "rounded-md border border-slate-200 dark:border-white/15 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50";

// Corrige a presença na mão: vale sobre a gravação e a nota do vendedor.
// "Automático" tira a correção e volta pra régua (gravação ou nota #call).
export function PresencaBotoes({
  id,
  situacao,
  fonte,
}: {
  id: string;
  situacao: string;
  fonte: string | null;
}) {
  const router = useRouter();
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function marcar(presenca: "realizada" | "falta" | null) {
    setRodando(true);
    setErro(null);
    try {
      const res = await fetch("/api/calls/presenca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, presenca }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErro(j.error ?? `Erro ${res.status}`);
      else router.refresh();
    } catch {
      setErro("Falha de rede");
    }
    setRodando(false);
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {situacao !== "aconteceu" && (
        <button className={BTN} disabled={rodando} onClick={() => marcar("realizada")} title="Marcar que a call aconteceu">
          ✓ Aconteceu
        </button>
      )}
      {situacao !== "falta" && (
        <button className={BTN} disabled={rodando} onClick={() => marcar("falta")} title="Marcar que o lead faltou">
          ✗ Faltou
        </button>
      )}
      {fonte === "painel" && (
        <button
          className={BTN}
          disabled={rodando}
          onClick={() => marcar(null)}
          title="Tirar a correção e voltar pra gravação ou nota do vendedor"
        >
          ↺ Automático
        </button>
      )}
      {erro && <span className="text-[11px] text-rose-600 dark:text-rose-400">{erro}</span>}
    </span>
  );
}
