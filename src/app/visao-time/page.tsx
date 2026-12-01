import { getDashboardData } from "@/lib/data";
import { funnelStages, inRange, isoToday, monthKey, mqlPerSeller, paidSales, sum } from "@/lib/metrics";
import { brl, num } from "@/lib/format";
import { Card, DemoBanner, KpiCard, PageHeader } from "@/components/ui";
import { PainelMqlOrigem } from "@/components/PainelMqlOrigem";
import { agruparPorTags } from "@/lib/tag-groups";
import { canalDoLead, hasUtm } from "@/lib/origin";
import { DateRangePicker } from "@/components/DateRangePicker";
import Link from "next/link";

export const dynamic = "force-dynamic";

// Visão geral só com o que é do time de vendas (Fernando, 01/12: "faz um
// painel igual o visão geral mas só com dados dos vendedores"). Feito pros
// closers: vendas com vendedor, MQLs, funil e ranking por vendedor. Fica de
// fora o que é da empresa: faturamento total (TMB sem vendedor, imersão),
// tráfego, CAC e contratação.

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const reYMD = /^\d{4}-\d{2}-\d{2}$/;

function ultimoDiaDoMes(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86400000) + 1;
}

export default async function VisaoTimePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const data = await getDashboardData();
  const today = isoToday();
  const month = monthKey(today);

  const sp = await searchParams;
  const inicioMes = `${month}-01`;
  const temPeriodo = Boolean(sp.from && sp.to && reYMD.test(sp.from) && reYMD.test(sp.to) && sp.from <= sp.to);
  const de = temPeriodo ? sp.from! : inicioMes;
  const ate = temPeriodo ? sp.to! : today;
  const ateEfetivo = ate < today ? ate : today;
  const diasPeriodo = Math.max(1, diasEntre(de, ateEfetivo));
  const [py, pm] = month.split("-").map(Number);
  const mesPassado = new Date(Date.UTC(py, pm - 2, 1)).toISOString().slice(0, 7);
  const ehMesAtual = de === inicioMes && ate >= today && ate <= ultimoDiaDoMes(month);
  const ehMesInteiro = de.endsWith("-01") && ate === ultimoDiaDoMes(de.slice(0, 7));
  const ehMesPassado = de === `${mesPassado}-01` && ate === ultimoDiaDoMes(mesPassado);
  const sufixo = ehMesAtual
    ? "no mês"
    : ehMesInteiro
      ? `em ${MESES[Number(de.slice(5, 7)) - 1]}/${de.slice(2, 4)}`
      : de === ate
        ? `em ${de.slice(8, 10)}/${de.slice(5, 7)}`
        : "no período";
  const noPeriodo = <T,>(items: T[], getDate: (t: T) => string) => inRange(items, getDate, de, ate);

  // Só vendas pagas com vendedor.
  const vendasTime = paidSales(data.sales).filter((s) => s.sellerId);
  const vendasHoje = vendasTime.filter((s) => s.saleDate === today);
  const vendasP = noPeriodo(vendasTime, (s) => s.saleDate);
  const fatHoje = sum(vendasHoje.map((s) => s.amount));
  const fatP = sum(vendasP.map((s) => s.amount));
  const ticket = vendasP.length > 0 ? fatP / vendasP.length : null;
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = Number(ultimoDiaDoMes(month).slice(8, 10));
  const projecao = dayOfMonth > 0 ? Math.round((fatP / dayOfMonth) * daysInMonth) : fatP;

  const leadsP = noPeriodo(data.leads, (l) => l.createdAt);
  const mqlsP = data.leads.filter((l) => l.mqlAt && l.mqlAt >= de && l.mqlAt <= ate);
  const mqlsHoje = data.leads.filter((l) => l.mqlAt && l.mqlAt.slice(0, 10) === today).length;
  const mqlSemVendedor = mqlsP.filter((l) => !l.sellerId).length;
  const mqlPorDia = mqlsP.length / diasPeriodo;
  const mqlPorVenda = vendasP.length > 0 ? mqlsP.length / vendasP.length : null;
  const conversao = mqlsP.length > 0 ? (vendasP.length / mqlsP.length) * 100 : null;
  const mqlCap = mqlPerSeller(data, 90, today);
  const stages = funnelStages(leadsP);

  // Ranking por vendedor no período.
  const ativos = data.sellers.filter((s) => s.isActive);
  const ids = new Set([...ativos.map((s) => s.id), ...vendasP.map((s) => s.sellerId)]);
  const nomePorId = new Map(data.sellers.map((s) => [s.id, s.name]));
  const linhas = [...ids]
    .map((id) => {
      const minhas = vendasP.filter((s) => s.sellerId === id);
      const mql = mqlsP.filter((l) => l.sellerId === id).length;
      return {
        id,
        nome: nomePorId.get(id) ?? "Sem nome",
        hoje: vendasHoje.filter((s) => s.sellerId === id).length,
        vendas: minhas.length,
        fat: sum(minhas.map((s) => s.amount)),
        mql,
        conv: mql > 0 ? (minhas.length / mql) * 100 : null,
      };
    })
    .filter((l) => l.vendas > 0 || l.mql > 0 || ativos.some((s) => s.id === l.id))
    .sort((a, b) => b.fat - a.fat || b.vendas - a.vendas);

  const porTags = agruparPorTags([...data.leads, ...(data.leadsFundidos ?? [])], (l) => ({
    canal: canalDoLead(l),
    rastreado: hasUtm(l),
  }));
  const fatTimePorDia: Record<string, number> = {};
  for (const s of vendasTime) fatTimePorDia[s.saleDate] = (fatTimePorDia[s.saleDate] ?? 0) + s.amount;

  const plural = (n: number, um: string, varios: string) => `${num(n)} ${n === 1 ? um : varios}`;

  return (
    <div>
      <PageHeader title="Visão do time" subtitle="Vendas, MQLs e funil do time de vendas" />
      <DemoBanner show={data.isDemo} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-zinc-400">Período</span>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface p-0.5">
            {[
              { label: "Este mês", href: "/visao-time", ativo: !temPeriodo || ehMesAtual },
              {
                label: "Mês passado",
                href: `/visao-time?from=${mesPassado}-01&to=${ultimoDiaDoMes(mesPassado)}`,
                ativo: ehMesPassado,
              },
            ].map((o) => (
              <Link
                key={o.label}
                href={o.href}
                scroll={false}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  o.ativo
                    ? "bg-slate-900 dark:bg-zinc-100 dark:text-zinc-900 text-white"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-800"
                }`}
              >
                {o.label}
              </Link>
            ))}
          </div>
        </div>
        <DateRangePicker placeholder="Este mês" minYear={2024} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <KpiCard
          label="Vendas do time hoje"
          value={brl(fatHoje)}
          tone="good"
          hint={plural(vendasHoje.length, "venda", "vendas")}
        />
        <KpiCard
          label={`Vendas do time ${sufixo}`}
          value={brl(fatP)}
          tone="good"
          hint={`${plural(vendasP.length, "venda", "vendas")}${ehMesAtual ? ` · projeção ${brl(projecao)}` : ""}`}
        />
        <KpiCard label={`Ticket médio ${sufixo}`} value={ticket !== null ? brl(ticket) : "—"} />
        <KpiCard
          label={`Conversão MQL → venda ${sufixo}`}
          value={conversao !== null ? `${num(conversao, 1)}%` : "—"}
          hint={mqlPorVenda !== null ? `${num(mqlPorVenda, 1)} MQL por venda` : undefined}
        />
        <KpiCard label="MQL hoje" value={num(mqlsHoje)} />
        <KpiCard
          label={`MQL ${sufixo}`}
          value={num(mqlsP.length)}
          hint={mqlSemVendedor > 0 ? `⚠ ${num(mqlSemVendedor)} sem vendedor` : "recebeu tag de qualificação"}
          tone={mqlSemVendedor > 0 ? "warn" : "neutral"}
        />
        <KpiCard
          label={`MQL/dia ${sufixo}`}
          value={num(mqlPorDia, 1)}
          hint={`${num(mqlsP.length)} MQL em ${plural(diasPeriodo, "dia", "dias")}`}
        />
        <KpiCard label="MQL por vendedor" value={`~${num(mqlCap.avgPerMonth)}/mês`} hint="média histórica (90d)" />
      </div>

      <Card title={`Por vendedor ${sufixo}`} className="mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px] tabular-nums">
            <thead>
              <tr className="text-left text-xs text-slate-500 dark:text-zinc-400 uppercase tracking-wide border-b border-slate-200 dark:border-white/10">
                <th className="py-2">Vendedor</th>
                {ehMesAtual && <th className="py-2 text-right">Hoje</th>}
                <th className="py-2 text-right">Vendas</th>
                <th className="py-2 text-right">Valor vendido</th>
                <th className="py-2 text-right">MQL recebidos</th>
                <th className="py-2 text-right">Conversão</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 dark:border-white/5 last:border-0">
                  <td className="py-2 font-medium text-slate-800 dark:text-zinc-100">{l.nome}</td>
                  {ehMesAtual && <td className="py-2 text-right">{num(l.hoje)}</td>}
                  <td className="py-2 text-right">{num(l.vendas)}</td>
                  <td className="py-2 text-right">{brl(l.fat)}</td>
                  <td className="py-2 text-right">{num(l.mql)}</td>
                  <td className="py-2 text-right">{l.conv !== null ? `${num(l.conv, 1)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-400 dark:text-zinc-500 mt-2">
          Vendas pagas com vendedor no período. MQL recebidos = MQLs do período atribuídos ao vendedor.
          Vendas parceladas na TMB ainda não têm vendedor e não entram aqui.
        </p>
      </Card>

      <PainelMqlOrigem
        hoje={today}
        porTags={porTags}
        faturamentoPorDia={fatTimePorDia}
        legendaMql={
          <p key="legenda-mql" className="text-xs text-slate-400 dark:text-zinc-500 mt-2">
            MQL = contato que respondeu a pesquisa e recebeu tag de qualificação (lead-a5e, lead-gigantes,
            lead-quente, lead-muito-quente ou lead-frio — muito-frio fica fora), contado no dia em que a tag
            chegou.
          </p>
        }
        funil={
          <Card key="funil" title={`Funil ${sufixo}`} className="lg:col-span-2">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
              {stages.map((stage, i) => (
                <div
                  key={stage.label}
                  className="rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 p-4"
                >
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{stage.label}</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-zinc-100 mt-1">{num(stage.count)}</div>
                  {i > 0 && stages[0].count > 0 && (
                    <div className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">
                      {num((stage.count / stages[0].count) * 100, 1)}% dos captados
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        }
      />
    </div>
  );
}
