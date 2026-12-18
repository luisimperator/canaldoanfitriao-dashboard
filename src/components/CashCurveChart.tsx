"use client";

import { useEffect, useRef, useState } from "react";
import { brl } from "@/lib/format";
import type { ProjecaoCaixa } from "@/lib/politica-distribuicao";

// Curva de caixa projetada: saldo dia a dia (disponível + entradas previstas
// − saídas previstas), com barras de entrada, marcadores de saída, linha do
// dia do evento, "menor caixa" no vale e o colchão exigido pela política de
// caixa. É o gráfico de disrupção: se a linha encosta no colchão (ou fura o
// zero), tem aperto.
//
// O colchão vem da política (piso operacional ou cofre acumulado, o que for
// maior) — antes essa linha era "10% do disponível", um piso que subia quando
// o caixa estava gordo e descia quando estava magro, ou seja, o oposto do que
// um piso de segurança precisa fazer.
//
// Com `projecao` (migração 0193) a linha cheia é a MESMA conta da política de
// distribuição: além do contratado, soma a venda nova no prazo de cada método
// (Pix/boleto na hora, cartão ~30 dias depois), a TMB e desconta o gasto de
// rotina. Antes a curva só tinha o contratado — sem venda nova, sem TMB, sem
// rotina — e a distribuição somava venda nova sem prazo; as duas discordavam e
// a curva furava o zero depois da retirada (Fernando, 18/12). A tracejada é o
// teste de estresse: só o que já foi vendido, sem venda nova nenhuma.

interface Fluxo {
  dia: string; // YYYY-MM-DD
  valor: number;
  /** rótulo pro detalhamento do tooltip (ex.: "Eduzz · 12 cobranças", "Boleto Facebook") */
  nome?: string;
}

const H = 260;
const M_TOP = 34;
const M_BOT = 34;
const M_X = 12;

const dataUTC = (iso: string) => new Date(`${iso}T12:00:00Z`);
const HORIZONTE_DIAS = 60;
const diffDias = (a: string, b: string) =>
  Math.round((dataUTC(a).getTime() - dataUTC(b).getTime()) / 86_400_000);
const addDias = (iso: string, n: number) => {
  const d = dataUTC(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const kFmt = (v: number) =>
  Math.abs(v) >= 10_000
    ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k`
    : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function CashCurveChart({
  hoje,
  disponivel,
  entradas,
  saidas,
  evento,
  colchao,
  projecao,
}: {
  hoje: string;
  disponivel: number;
  entradas: Fluxo[];
  saidas: Fluxo[];
  evento?: { dia: string; label: string };
  /** Piso que a política de caixa exige (piso operacional ou cofre acumulado). */
  colchao?: { valor: number; label: string };
  /** Premissas da política: venda nova, TMB e rotina dia a dia. */
  projecao?: ProjecaoCaixa | null;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(680);
  const [hoverDia, setHoverDia] = useState<string | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((es) => {
      const w = es[0]?.contentRect.width;
      if (w) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // horizonte fixo de 60 dias (Fernando, 18/12: "bota só 60 dias"). Ir até o
  // último fluxo esticava a curva até a última parcela do Asaas, um ano à
  // frente, e achatava os próximos dois meses, que são o que importa.
  const totalDias = HORIZONTE_DIAS;

  const entradaDe = new Map<string, number>();
  for (const e of entradas) entradaDe.set(e.dia, (entradaDe.get(e.dia) ?? 0) + e.valor);
  const saidaDe = new Map<string, number>();
  for (const s of saidas) saidaDe.set(s.dia, (saidaDe.get(s.dia) ?? 0) + s.valor);

  // detalhamento nominal por dia (pro tooltip): entradas +, saídas −
  const fluxosDe = new Map<string, { nome: string; valor: number }[]>();
  for (const e of entradas) {
    if (!e.nome) continue;
    const l = fluxosDe.get(e.dia) ?? [];
    l.push({ nome: e.nome, valor: e.valor });
    fluxosDe.set(e.dia, l);
  }
  for (const s of saidas) {
    const l = fluxosDe.get(s.dia) ?? [];
    l.push({ nome: s.nome ?? "Saída programada", valor: -s.valor });
    fluxosDe.set(s.dia, l);
  }

  // série diária do saldo projetado. `saldo` = linha cheia (contratado +
  // premissas da política); `semVendas` = tracejada (sem venda nova).
  type Dia = {
    dia: string;
    saldo: number;
    semVendas: number;
    entrada: number;
    saida: number;
    nova: number;
    tmb: number;
    rotina: number;
  };
  const tmbPrevDe = new Map<string, number>();
  for (const t of projecao?.tmbPrevisao ?? []) tmbPrevDe.set(t.dia, (tmbPrevDe.get(t.dia) ?? 0) + t.valor);
  const dias: Dia[] = [];
  let contratado = disponivel;
  let tmbPrev = 0;
  for (let i = 0; i <= totalDias; i++) {
    const dia = addDias(hoje, i);
    const entrada = entradaDe.get(dia) ?? 0;
    const saida = saidaDe.get(dia) ?? 0;
    contratado += entrada - saida;
    let nova = 0;
    let tmb = 0;
    let rotina = 0;
    if (projecao) {
      const r = projecao.novaFracaoRapida;
      nova = projecao.novaPorDia * (r * i + (1 - r) * Math.max(i - projecao.novaLagDias, 0));
      if (i > 0) tmbPrev += tmbPrevDe.get(dia) ?? 0;
      const depoisDaPrevisao = projecao.tmbCobreAte ? Math.max(diffDias(dia, projecao.tmbCobreAte), 0) : i;
      tmb = projecao.tmbParado + tmbPrev + projecao.tmbPorDia * depoisDaPrevisao;
      rotina = projecao.rotinaPorDia * i;
    }
    dias.push({
      dia,
      saldo: contratado + nova + tmb - rotina,
      semVendas: contratado + tmb - rotina,
      entrada,
      saida,
      nova,
      tmb,
      rotina,
    });
  }

  const piso = colchao ? Math.round(colchao.valor) : null;
  const menor = dias.reduce((a, d) => (d.saldo < a.saldo ? d : a), dias[0]);
  // A escala segue a linha cheia: a tracejada (sem venda nenhuma) despenca
  // mês a mês e, se entrasse na escala, espremia a curva real num canto.
  // Ela sai pelo pé do gráfico (clip) e o valor dela fica no tooltip.
  const maxSaldo = Math.max(...dias.map((d) => d.saldo), piso ?? 0);
  const minSaldo = Math.min(...dias.map((d) => d.saldo), 0);
  const estreito = width < 520;
  const maxEntrada = Math.max(...dias.map((d) => d.entrada), 1);

  const innerW = width - M_X * 2;
  const innerH = H - M_TOP - M_BOT;
  const span = maxSaldo - minSaldo || 1;
  const xOf = (dia: string) => M_X + (diffDias(dia, hoje) / totalDias) * innerW;
  const yOf = (v: number) => M_TOP + innerH - ((v - minSaldo) / span) * innerH;
  const baseY = M_TOP + innerH;

  const linha = dias.map((d, i) => `${i === 0 ? "M" : "L"} ${xOf(d.dia).toFixed(1)} ${yOf(d.saldo).toFixed(1)}`).join(" ");
  const linhaSemVendas = projecao
    ? dias.map((d, i) => `${i === 0 ? "M" : "L"} ${xOf(d.dia).toFixed(1)} ${yOf(d.semVendas).toFixed(1)}`).join(" ")
    : null;

  // eixo de valores: ~4 faixas em passo "redondo" (10k, 20k, 25k, 50k, 100k…)
  const ticksY: number[] = [];
  {
    const bruto = span / 4;
    const mag = 10 ** Math.floor(Math.log10(Math.max(bruto, 1)));
    const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? 10 * mag;
    for (let v = Math.ceil(minSaldo / passo) * passo; v <= maxSaldo; v += passo) ticksY.push(v);
  }
  const area = `${linha} L ${xOf(dias[dias.length - 1].dia).toFixed(1)} ${baseY} L ${M_X} ${baseY} Z`;

  // segundas-feiras pro eixo
  const segundas: string[] = [];
  {
    const d = dataUTC(hoje);
    const desloc = (8 - d.getUTCDay()) % 7 || 7;
    d.setUTCDate(d.getUTCDate() + desloc);
    while (diffDias(d.toISOString().slice(0, 10), hoje) <= totalDias) {
      segundas.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 7);
    }
  }
  const semanaPx = (7 / totalDias) * innerW;
  const tickCada = semanaPx >= 46 ? 1 : 2;

  // rótulos de fluxo (−saídas em rosa, +entradas grandes em verde), sem apinhar
  const marcas: { dia: string; texto: string; tipo: "saida" | "entrada" }[] = [];
  {
    const candidatos = dias
      .filter((d) => d.saida > 0 || d.entrada >= 0.55 * maxEntrada)
      .map((d) =>
        d.saida > 0
          ? { dia: d.dia, texto: `-${kFmt(d.saida)}`, tipo: "saida" as const, peso: d.saida }
          : { dia: d.dia, texto: `+${kFmt(d.entrada)}`, tipo: "entrada" as const, peso: d.entrada }
      )
      .sort((a, b) => b.peso - a.peso);
    const postos: number[] = [];
    for (const c of candidatos) {
      const x = xOf(c.dia);
      if (estreito && marcas.length >= 4) break;
      if (postos.every((p) => Math.abs(p - x) >= (estreito ? 70 : 62))) {
        postos.push(x);
        marcas.push(c);
      }
    }
  }

  const hover = hoverDia ? dias.find((d) => d.dia === hoverDia) : null;

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const i = Math.max(0, Math.min(totalDias, Math.round(((rx - M_X) / innerW) * totalDias)));
    setHoverDia(dias[i]?.dia ?? null);
  }

  const mostraEvento = evento && evento.dia >= hoje && diffDias(evento.dia, hoje) <= totalDias;

  return (
    <div ref={wrapRef} className="relative">
      <svg width={width} height={H} className="block">
        <defs>
          <clipPath id="cc-plot">
            <rect x={0} y={M_TOP - 12} width={width} height={baseY - M_TOP + 12} />
          </clipPath>
          <linearGradient id="ccg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* grade semanal + eixo */}
        {segundas.map((s, i) => (
          <g key={s}>
            <line x1={xOf(s)} y1={M_TOP - 4} x2={xOf(s)} y2={baseY} className="stroke-slate-200 dark:stroke-white/[0.06]" strokeWidth={1} />
            {/* a data só aparece se não estiver em cima do "hoje" */}
            {i % tickCada === 0 && xOf(s) - M_X > 34 && (
              <text x={xOf(s)} y={baseY + 16} textAnchor="middle" fontSize={10} className="fill-slate-400 dark:fill-zinc-500">
                {dataUTC(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })}
              </text>
            )}
          </g>
        ))}
        <text x={M_X} y={baseY + 16} fontSize={10} fontWeight={700} className="fill-slate-500 dark:fill-zinc-400">
          hoje
        </text>

        {/* eixo de valores (as linhas; os rótulos vão por cima das barras, lá embaixo) */}
        {ticksY.filter((v) => v !== 0).map((v) => (
          <line key={`y-${v}`} x1={M_X} y1={yOf(v)} x2={width - M_X} y2={yOf(v)} className="stroke-slate-100 dark:stroke-white/[0.04]" strokeWidth={1} />
        ))}

        {/* zero (só se o saldo fura) */}
        {minSaldo < 0 && (
          <line x1={M_X} y1={yOf(0)} x2={width - M_X} y2={yOf(0)} stroke="#e11d48" strokeWidth={1} strokeDasharray="4 3" opacity={0.7} />
        )}

        {/* colchão exigido pela política de caixa */}
        {piso !== null && (
          <>
            <line x1={M_X} y1={yOf(piso)} x2={width - M_X} y2={yOf(piso)} stroke="#d97706" strokeWidth={1} strokeDasharray="5 4" opacity={0.8} />
            <text x={width - M_X - 4} y={yOf(piso) - 5} textAnchor="end" fontSize={10} fontWeight={600} className="fill-amber-600 dark:fill-amber-400">
              {estreito ? `colchão · ${kFmt(piso)}` : `colchão · ${brl(piso)} (${colchao!.label})`}
            </text>
          </>
        )}

        {/* barras de entrada (na base) */}
        {dias.filter((d) => d.entrada > 0).map((d) => {
          const h = Math.max((d.entrada / maxEntrada) * 34, 2);
          return (
            <rect key={`e-${d.dia}`} x={xOf(d.dia) - 2} y={baseY - h} width={4} height={h} fill="#059669" opacity={0.45} rx={1} />
          );
        })}

        {/* dia do evento */}
        {mostraEvento && (
          <g>
            <line x1={xOf(evento.dia)} y1={M_TOP - 12} x2={xOf(evento.dia)} y2={baseY} stroke="#8b5cf6" strokeWidth={1.2} strokeDasharray="5 4" />
            <text x={xOf(evento.dia) + 4} y={M_TOP - 16} fontSize={10} fontWeight={700} className="fill-violet-600 dark:fill-violet-400">
              {evento.label}
            </text>
          </g>
        )}

        {/* área + linha do saldo */}
        <path d={area} fill="url(#ccg)" />
        {linhaSemVendas && (
          <path d={linhaSemVendas} clipPath="url(#cc-plot)" fill="none" stroke="#94a3b8" strokeWidth={1.4} strokeDasharray="4 4" strokeLinejoin="round" opacity={0.9} />
        )}
        <path d={linha} fill="none" stroke="#10b981" strokeWidth={2.2} strokeLinejoin="round" />

        {ticksY.map((v) => (
          <text key={`yl-${v}`} x={M_X + 2} y={yOf(v) - 3} fontSize={9.5} className="fill-slate-400 dark:fill-zinc-500">
            {v === 0 ? "R$ 0" : kFmt(v).replace("R$ -", "−R$ ")}
          </text>
        ))}

        {/* marcadores de saída (pontos na curva) */}
        {dias.filter((d) => d.saida > 0).map((d) => (
          <circle key={`s-${d.dia}`} cx={xOf(d.dia)} cy={yOf(d.saldo)} r={4} fill="#fb7185" stroke="#be123c" strokeWidth={1} />
        ))}

        {/* rótulos de fluxo */}
        {marcas.map((m) => {
          const d = dias.find((x) => x.dia === m.dia)!;
          return (
            <text
              key={`m-${m.dia}`}
              x={Math.min(Math.max(xOf(m.dia), M_X + 26), width - M_X - 26)}
              y={yOf(d.saldo) - 10}
              textAnchor="middle"
              fontSize={10.5}
              fontWeight={700}
              className={m.tipo === "saida" ? "fill-rose-600 dark:fill-rose-400" : "fill-emerald-600 dark:fill-emerald-400"}
            >
              {m.texto}
            </text>
          );
        })}

        {/* menor caixa */}
        <g>
          <circle cx={xOf(menor.dia)} cy={yOf(menor.saldo)} r={5} fill="none" stroke="#d97706" strokeWidth={1.5} strokeDasharray="2 2" />
          <text
            x={Math.min(Math.max(xOf(menor.dia) + 8, 70), width - 190)}
            /* Quando o vale está perto do colchão, os dois rótulos caem na
               mesma linha e viram um borrão. Vale acima do colchão: o rótulo
               desce pra logo abaixo da linha do colchão (a curva está acima e o
               rótulo da saída do dia fica livre). Abaixo: sobe pra cima do ponto. */
            y={
              piso !== null && Math.abs(yOf(menor.saldo) + 22 - (yOf(piso) - 5)) < 18
                ? menor.saldo >= piso
                  ? yOf(piso) + 14
                  : yOf(menor.saldo) - 12
                : yOf(menor.saldo) + 22
            }
            fontSize={11}
            fontWeight={700}
            className="fill-amber-600 dark:fill-amber-400"
          >
            menor caixa · {brl(menor.saldo)} ({dataUTC(menor.dia).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })})
          </text>
        </g>

        <rect x={0} y={0} width={width} height={H} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHoverDia(null)} />
        {hover && (
          <line x1={xOf(hover.dia)} y1={M_TOP} x2={xOf(hover.dia)} y2={baseY} className="stroke-slate-300 dark:stroke-white/20" strokeWidth={1} />
        )}
      </svg>

      {hover && (
        <div
          className="pointer-events-none absolute z-10 w-56 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface-2 p-3 shadow-xl"
          style={{ left: Math.min(Math.max(xOf(hover.dia) - 112, 0), width - 228), top: 0 }}
        >
          <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
            {dataUTC(hover.dia).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).replace(".", "")}
          </div>
          <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {brl(hover.saldo)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-zinc-500">saldo projetado no fim do dia</div>
          {projecao && (
            <ul className="mt-1.5 space-y-0.5 border-t border-slate-100 dark:border-white/[0.06] pt-1.5 text-[11px]">
              <li className="text-[10px] uppercase tracking-wide text-slate-400 dark:text-zinc-500">acumulado desde hoje</li>
              {[
                { nome: "Vendas novas", valor: hover.nova },
                { nome: "TMB", valor: hover.tmb },
                { nome: "Gasto de rotina", valor: -hover.rotina },
              ].map((f) => (
                <li key={f.nome} className="flex justify-between gap-2">
                  <span className="truncate text-slate-600 dark:text-zinc-400">{f.nome}</span>
                  <span className={`shrink-0 font-semibold tabular-nums ${f.valor >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                    {f.valor >= 0 ? "+" : "−"} {brl(Math.abs(f.valor))}
                  </span>
                </li>
              ))}
              <li className="flex justify-between gap-2">
                <span className="truncate text-slate-500 dark:text-zinc-500">Se não vender mais nada</span>
                <span className={`shrink-0 font-semibold tabular-nums ${hover.semVendas >= 0 ? "text-slate-600 dark:text-zinc-300" : "text-rose-600 dark:text-rose-400"}`}>
                  {brl(hover.semVendas)}
                </span>
              </li>
            </ul>
          )}
          {(fluxosDe.get(hover.dia) ?? []).length > 0 && (
            <ul className="mt-1.5 space-y-0.5 border-t border-slate-100 dark:border-white/[0.06] pt-1.5">
              {(fluxosDe.get(hover.dia) ?? [])
                .sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor))
                .slice(0, 6)
                .map((f, i) => (
                  <li key={i} className="flex justify-between gap-2 text-[11px]">
                    <span className="truncate text-slate-600 dark:text-zinc-400">{f.nome}</span>
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${f.valor >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
                    >
                      {f.valor >= 0 ? "+" : "−"} {brl(Math.abs(f.valor))}
                    </span>
                  </li>
                ))}
              {(fluxosDe.get(hover.dia) ?? []).length > 6 && (
                <li className="text-[11px] text-slate-400 dark:text-zinc-500">
                  +{(fluxosDe.get(hover.dia) ?? []).length - 6} outros
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: "#10b981" }} /> Saldo projetado{projecao ? " (vendas na média)" : ""}</span>
        {projecao && (
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t border-dashed" style={{ borderColor: "#94a3b8" }} /> Se não vender mais nada</span>
        )}
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-1.5 rounded-sm" style={{ background: "#059669", opacity: 0.5 }} /> Entradas previstas</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: "#fb7185" }} /> Saída programada</span>
        {mostraEvento && (
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: "#8b5cf6" }} /> {evento.label} ({dataUTC(evento.dia).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })})</span>
        )}
        {colchao && (
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t border-dashed" style={{ borderColor: "#d97706" }} /> Colchão exigido</span>
        )}
      </div>
    </div>
  );
}
