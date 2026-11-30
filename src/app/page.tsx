import { getDashboardData } from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  capacityAnalysis,
  funnelStages,
  inRange,
  isoToday,
  monthKey,
  mqlPerSeller,
  paidSales,
  sum,
} from "@/lib/metrics";
import { brl, num } from "@/lib/format";
import { Card, DemoBanner, KpiCard, PageHeader } from "@/components/ui";
import { PainelMqlOrigem } from "@/components/PainelMqlOrigem";
import { agruparPorTags } from "@/lib/tag-groups";
import { canalDoLead, hasUtm } from "@/lib/origin";
import { DateRangePicker } from "@/components/DateRangePicker";
import Link from "next/link";

export const dynamic = "force-dynamic";

// Ingressos pagos da imersão (dia de São Paulo do pagamento e valor).
async function imersoesPagas(): Promise<{ dia: string; valor: number }[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data } = await supabase
    .from("imersao_compradores")
    .select("pago_em, created_at, valor")
    .eq("status", "pago")
    .limit(5000);
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
  return ((data ?? []) as { pago_em: string | null; created_at: string; valor: number | string | null }[]).map((r) => ({
    dia: fmt.format(new Date(r.pago_em ?? r.created_at)),
    valor: Number(r.valor ?? 0),
  }));
}

// Vendas parceladas na TMB (boleto) efetivadas: ficam em tmb_pedidos_raw, fora
// de `sales` (que só recebe Eduzz). Entram no faturamento e na contagem de
// vendas (Fernando, 21/11: "Demorando pro dado refletir o real" — as 13 vendas
// da TMB de novembro, R$ 71,8 mil, não apareciam). Valor = valor total do
// pedido, no dia em que foi efetivado (data da TMB, horário de Brasília).
async function vendasTmb(): Promise<{ dia: string; valor: number }[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data } = await supabase
    .from("tmb_pedidos_raw")
    .select("data_efetivado, valor_total")
    .eq("status_pedido", "Efetivado")
    .not("data_efetivado", "is", null)
    .limit(5000);
  return ((data ?? []) as { data_efetivado: string; valor_total: number | string | null }[]).map((r) => ({
    dia: String(r.data_efetivado).slice(0, 10),
    valor: Number(r.valor_total ?? 0),
  }));
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const reYMD = /^\d{4}-\d{2}-\d{2}$/;

function ultimoDiaDoMes(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86400000) + 1;
}

export default async function VisaoGeralPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const data = await getDashboardData();
  const today = isoToday();
  const month = monthKey(today);

  // Período dos cards (?from&to do seletor). Padrão: este mês até hoje. Os
  // cards de "hoje", MQL por vendedor e capacidade do time não seguem o
  // período: são retrato do momento.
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
  // "no mês", "em out/26", "em 15/10" ou "no período" — vai no rótulo dos cards.
  const sufixo = ehMesAtual
    ? "no mês"
    : ehMesInteiro
      ? `em ${MESES[Number(de.slice(5, 7)) - 1]}/${de.slice(2, 4)}`
      : de === ate
        ? `em ${de.slice(8, 10)}/${de.slice(5, 7)}`
        : "no período";
  const noPeriodo = <T,>(items: T[], getDate: (t: T) => string) => inRange(items, getDate, de, ate);

  const sales = paidSales(data.sales);
  const salesToday = sales.filter((s) => s.saleDate === today);
  const salesP = noPeriodo(sales, (s) => s.saleDate);
  // Imersão (ingresso de R$ 27): fica em imersao_compradores, fora de `sales`
  // pra não contar como venda do time; entra só no faturamento (Fernando,
  // 17/11: "tivemos vendas hoje da imersão paga, pq não tá contando?").
  const [imersoes, tmb] = await Promise.all([imersoesPagas(), vendasTmb()]);
  const imersoesHoje = imersoes.filter((i) => i.dia === today);
  const imersoesP = noPeriodo(imersoes, (i) => i.dia);
  const tmbHoje = tmb.filter((t) => t.dia === today);
  const tmbP = noPeriodo(tmb, (t) => t.dia);
  const revenueToday =
    sum(salesToday.map((s) => s.amount)) + sum(tmbHoje.map((t) => t.valor)) + sum(imersoesHoje.map((i) => i.valor));
  const revenueP = sum(salesP.map((s) => s.amount)) + sum(tmbP.map((t) => t.valor)) + sum(imersoesP.map((i) => i.valor));
  // Vendas = Eduzz (sales) + TMB; "(n pela TMB)" quando houver.
  const vendasHoje = salesToday.length + tmbHoje.length;
  const vendasP = salesP.length + tmbP.length;
  const textoVendas = (n: number, nTmb: number) =>
    `${num(n)} venda${n === 1 ? "" : "s"}${nTmb ? ` (${num(nTmb)} pela TMB)` : ""}`;
  const extraImersao = (lista: { valor: number }[]) =>
    lista.length ? ` + ${num(lista.length)} imers${lista.length === 1 ? "ão" : "ões"} (${brl(sum(lista.map((i) => i.valor)))})` : "";
  // Projeção do mês pelo ritmo atual (run rate) — só quando o período é o mês corrente.
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = Number(ultimoDiaDoMes(month).slice(8, 10));
  const projectedMonth =
    dayOfMonth > 0 ? Math.round((revenueP / dayOfMonth) * daysInMonth) : revenueP;

  const leadsToday = data.leads.filter((l) => l.createdAt === today).length;
  const leadsP = noPeriodo(data.leads, (l) => l.createdAt);

  const cap = capacityAnalysis(data);
  const spendP = sum(noPeriodo(data.adSpend, (a) => a.date).map((a) => a.amount));
  const cac = vendasP > 0 && spendP > 0 ? spendP / vendasP : null;
  const leadsPorVenda = vendasP > 0 ? leadsP.length / vendasP : null;
  // Quanto cada lead (e cada MQL) do período rendeu em faturamento — o mesmo
  // faturamento do card (Eduzz + TMB + imersão). Ao lado, o custo de tráfego
  // por lead/MQL, pra comparar (Fernando, 27/11).
  const fatPorLead = leadsP.length > 0 ? revenueP / leadsP.length : null;
  const custoPorLead = leadsP.length > 0 && spendP > 0 ? spendP / leadsP.length : null;

  const stages = funnelStages(leadsP);

  // MQL = contato que recebeu tag de qualificação (mql_at), contado no dia em
  // que a tag chegou — a mesma regra do gráfico e do gargalo. Não conta por
  // vendedor: muita gente ganha vendedor sem tag (lista de espera, broadcast,
  // muito-frio). Quem tem tag e ficou sem vendedor vira alerta no card.
  const mqlsP = data.leads.filter((l) => l.mqlAt && l.mqlAt >= de && l.mqlAt <= ate);
  const mqlSemVendedor = mqlsP.filter((l) => !l.sellerId).length;
  const taxaMqlP = leadsP.length > 0 ? (mqlsP.length / leadsP.length) * 100 : null;
  const mqlPerDay = mqlsP.length / diasPeriodo;
  const fatPorMql = mqlsP.length > 0 ? revenueP / mqlsP.length : null;
  const custoPorMql = mqlsP.length > 0 && spendP > 0 ? spendP / mqlsP.length : null;
  const mqlCap = mqlPerSeller(data, 90, today);
  // MQLs (dia em que a tag de qualificação chegou) e leads (dia em que entraram)
  // por dia, agrupados pelo conjunto de tags: o gráfico troca MQLs ↔ Leads e
  // tira tags no cliente.
  // A origem (canal das UTMs) vai junto, para a origem dos leads seguir a mesma
  // janela e as mesmas tags tiradas do gráfico.
  // Os contatos repetidos (fundidos pelo telefone) entram só aqui, como
  // reentrada: o total de Leads segue contando cada contato que entrou.
  const porTags = agruparPorTags([...data.leads, ...(data.leadsFundidos ?? [])], (l) => ({
    canal: canalDoLead(l),
    rastreado: hasUtm(l),
  }));
  // Faturamento gerado pelo time (vendas pagas com vendedor), por dia — a
  // sobreposição opcional do gráfico de MQLs.
  const fatTimePorDia: Record<string, number> = {};
  for (const s of sales) {
    if (s.sellerId) fatTimePorDia[s.saleDate] = (fatTimePorDia[s.saleDate] ?? 0) + s.amount;
  }

  const capTone =
    cap.verdict === "pode_contratar" ? "good" : cap.verdict === "quase" ? "warn" : "neutral";
  const capLabel =
    cap.verdict === "pode_contratar"
      ? "Dá para contratar +1 vendedor"
      : cap.verdict === "quase"
        ? "Quase lá para +1 vendedor"
        : cap.verdict === "falta_lead"
          ? "Faltam leads para +1 vendedor"
          : "Sem dados suficientes";

  return (
    <div>
      <PageHeader
        title="Visão geral"
        subtitle="Resumo do funil, das vendas e do caixa do Canal do Anfitrião"
      />
      <DemoBanner show={data.isDemo} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-zinc-400">Período</span>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface p-0.5">
            {[
              { label: "Este mês", href: "/", ativo: !temPeriodo || ehMesAtual },
              {
                label: "Mês passado",
                href: `/?from=${mesPassado}-01&to=${ultimoDiaDoMes(mesPassado)}`,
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
          label="Faturamento hoje"
          value={brl(revenueToday)}
          tone="good"
          hint={`${textoVendas(vendasHoje, tmbHoje.length)}${extraImersao(imersoesHoje)}`}
        />
        <KpiCard
          label={`Faturamento ${sufixo}`}
          value={brl(revenueP)}
          tone="good"
          hint={`${textoVendas(vendasP, tmbP.length)}${extraImersao(imersoesP)}${
            ehMesAtual ? ` · projeção ${brl(projectedMonth)}` : ""
          }`}
        />
        <KpiCard label="Leads hoje" value={num(leadsToday)} />
        <KpiCard label={`Leads ${sufixo}`} value={num(leadsP.length)} />
        <KpiCard
          label={`MQL ${sufixo}`}
          value={num(mqlsP.length)}
          hint={
            mqlSemVendedor > 0
              ? `⚠ ${num(mqlSemVendedor)} sem vendedor`
              : taxaMqlP !== null
                ? `${num(taxaMqlP, 1)}% dos leads viram MQL`
                : "recebeu tag de qualificação"
          }
          tone={mqlSemVendedor > 0 ? "warn" : "neutral"}
        />
        <KpiCard
          label={`MQL/dia ${sufixo}`}
          value={num(mqlPerDay, 1)}
          hint={`${num(mqlsP.length)} MQL em ${num(diasPeriodo)} dia${diasPeriodo === 1 ? "" : "s"}`}
        />
        <KpiCard
          label="MQL por vendedor"
          value={`~${num(mqlCap.avgPerMonth)}/mês`}
          hint="média histórica (90d)"
        />
        <KpiCard
          label={`Leads por venda ${sufixo}`}
          value={leadsPorVenda ? num(leadsPorVenda, 1) : "—"}
          hint={`${num(leadsP.length)} leads · ${num(vendasP)} vendas`}
        />
        <KpiCard
          label={`Faturamento por lead ${sufixo}`}
          value={fatPorLead !== null ? brl(fatPorLead) : "—"}
          tone="good"
          hint={`${num(leadsP.length)} leads${custoPorLead !== null ? ` · custo ${brl(custoPorLead)}/lead` : ""}`}
        />
        <KpiCard
          label={`Faturamento por MQL ${sufixo}`}
          value={fatPorMql !== null ? brl(fatPorMql) : "—"}
          tone="good"
          hint={`${num(mqlsP.length)} MQL${custoPorMql !== null ? ` · custo ${brl(custoPorMql)}/MQL` : ""}`}
        />
        <KpiCard
          label={`Custo por venda ${sufixo}`}
          value={cac ? brl(cac) : "—"}
          hint={`${brl(spendP)} em tráfego`}
        />
        <KpiCard
          label="Time de vendas"
          value={`${num(cap.activeSellers)} vendedores`}
          hint={
            cap.supportedSellers !== null
              ? `leads atuais sustentam ${num(cap.supportedSellers)}`
              : undefined
          }
        />
        <KpiCard label="Contratação" value={capLabel} tone={capTone} />
      </div>

      <PainelMqlOrigem
        hoje={today}
        porTags={porTags}
        faturamentoPorDia={fatTimePorDia}
        legendaMql={
          <p key="legenda-mql" className="text-xs text-slate-400 dark:text-zinc-500 mt-2">
            MQL = contato que respondeu a pesquisa e recebeu tag de qualificação (lead-a5e,
            lead-gigantes, lead-quente, lead-muito-quente ou lead-frio — muito-frio fica fora), contado
            no dia em que a tag chegou. Cada vendedor processa ~{num(mqlCap.avgPerMonth)} MQL/mês
            (média dos últimos 90 dias).
          </p>
        }
        funil={
          <Card key="funil" title={`Funil ${sufixo}`} className="lg:col-span-2">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
              {stages.map((stage, i) => (
                <div key={stage.label} className="rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 p-4">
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
