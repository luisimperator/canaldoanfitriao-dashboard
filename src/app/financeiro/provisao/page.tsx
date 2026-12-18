import Link from "next/link";
import { supabaseConfigured } from "@/lib/data";
import { getProvisaoCaixa, somaAte, METODO_LABEL } from "@/lib/provisao-caixa";
import { getSaidasInter } from "@/lib/saidas-inter";
import { fundeDias, getProvisaoAsaas } from "@/lib/provisao-asaas";
import { CashCurveChart } from "@/components/CashCurveChart";
import { brl, shortDate } from "@/lib/format";
import { Card, DemoBanner, PageHeader } from "@/components/ui";
import { ProvisaoTimeline } from "@/components/ProvisaoTimeline";
import { ProvisaoRows } from "@/components/ProvisaoRows";
import { SaldoEduzzForm } from "@/components/SaldoEduzzForm";
import { SaidasProgramadas } from "@/components/SaidasProgramadas";
import { CardDistribuicao } from "@/components/CardDistribuicao";
import { CardRaspagem } from "@/components/CardRaspagem";
import { SeletorDistribuicao } from "@/components/SeletorDistribuicao";
import { getDistribuicao, getDistribuicaoProxima } from "@/lib/distribuicao";

export const dynamic = "force-dynamic";

// Provisão de caixa: quanto já caiu (Inter + saldo Eduzz) e quando o resto
// libera na Eduzz — pago com creditDate exato + a vencer por previsão — com
// as saídas previstas do mês. Modelo de dados em @/lib/provisao-caixa.

function addDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function fimDoMes(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

// Mesmo dia do mês seguinte (só o mês importa: é pro rótulo do botão).
function proximoMes(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 15)).toISOString().slice(0, 10);
}

// 4º Encontro de Anfitriões — marcado na curva de caixa enquanto não passa.
const EVENTO = { dia: "2026-07-18", label: "4º Encontro" };

// "dezembro", "janeiro"… do mês de uma data ISO.
function nomeDoMes(iso: string): string {
  return new Date(`${iso.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });
}

export default async function ProvisaoPage({
  searchParams,
}: {
  searchParams: Promise<{ dist?: string }>;
}) {
  // ?dist=proximo mostra a prévia da distribuição do mês que vem (Fernando,
  // 28/11: "pra prever janeiro já contando a distribuição do próximo mês e a
  // saída do meta e tal").
  const sp = await searchParams;
  const verProximo = sp.dist === "proximo";
  // A página só precisava de getDashboardData() pro aviso de demonstração — e
  // ela traz o painel inteiro (~25 MB, grande demais pro cache), o que deixava
  // cada abertura da Provisão com 10–20 s. O aviso só depende do Supabase.
  const isDemo = !supabaseConfigured();
  const p = await getProvisaoCaixa();
  // distribuicao_status() já traz a política por dentro — pedir as duas coisas
  // separadas fazia a página varrer eduzz_sales_raw uma vez a mais.
  const [inter, asaas, distrib, proxima] = p
    ? await Promise.all([
        getSaidasInter(p.hoje),
        getProvisaoAsaas(p.hoje),
        getDistribuicao(),
        // sempre: além do seletor, a curva usa as contas estimadas dos meses
        // sem linha (Meta, Simples) e a prévia do mês seguinte
        getDistribuicaoProxima(),
      ])
    : [
        { ok: false, saidas: [] as never[] },
        { ok: false, erro: undefined, saldo: 0, pagoPorDia: [], vencerPorDia: [] },
        null,
        null,
      ];
  const politica = distrib?.politica ?? null;
  const politicaProxima = proxima?.status.politica ?? null;
  // Patrocínio em dólar já faturado (PriceLabs, Guesty — 0195/0196): a mesma
  // lista que a distribuição soma, no câmbio do dia.
  const patrocinio = politica?.patrocinio ?? politicaProxima?.patrocinio ?? null;
  const patAbertas = (patrocinio?.invoices ?? []).filter((i) => i.aReceber > 0);

  if (!p) {
    return (
      <div>
        <PageHeader title="Provisão de caixa" subtitle="Quanto já caiu e quando o resto libera na Eduzz" />
        <DemoBanner show={isDemo} />
        <Card title="Sem dados">
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            A provisão precisa do Supabase configurado, das vendas da Eduzz e do extrato do Inter.
          </p>
        </Card>
      </div>
    );
  }

  // Fonte do saldo Eduzz: extrato completo (cravado, sync automático); a âncora
  // manual só entra se o extrato ainda não tiver sincronizado.
  const saldoEduzz =
    p.saldoEduzzExtrato != null
      ? p.saldoEduzzExtrato.valor
      : p.saldoEduzzAncora != null
        ? p.saldoEduzzAncora.valor + p.liberadoDesdeAncora
        : null;
  // Saque que saiu da Eduzz e ainda não caiu no Inter: é nosso e já não está
  // em nenhum dos dois saldos. A política de distribuição conta (caixa_hoje);
  // sem ele aqui a curva ficava R$ 54,7 mil abaixo e ia pro negativo em 19/11.
  const disponivel = p.saldoInter + (saldoEduzz ?? 0) + asaas.saldo + p.saquesTransitoTotal;

  // Eduzz + Asaas fundidos por dia (mesmo shape, mesmas séries do gráfico)
  const pagoAll = fundeDias(p.pagoPorDia, asaas.pagoPorDia);
  const vencerAll = fundeDias(p.aVencerPorDia, asaas.vencerPorDia);
  const aLiberarTotal = Math.round(pagoAll.reduce((a, d) => a + d.valor, 0));
  const aLiberarCobrancas = pagoAll.reduce((a, d) => a + d.cobrancas, 0);
  const aVencerTotal = Math.round(vencerAll.reduce((a, d) => a + d.valor, 0));
  const aVencerCobrancas = vencerAll.reduce((a, d) => a + d.cobrancas, 0);

  const corte30 = addDias(p.hoje, 30);
  const corteMes = fimDoMes(p.hoje);
  const mesNome = new Date(`${p.hoje}T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });
  const mesCap = mesNome.charAt(0).toUpperCase() + mesNome.slice(1);

  const patAte = (corte: string) =>
    patAbertas.filter((i) => i.dia <= corte).reduce((a, i) => a + i.aReceber, 0);
  const d30 = {
    pago: somaAte(pagoAll, corte30),
    prev: somaAte(vencerAll, corte30),
    pat: patAte(corte30),
  };
  const mes = {
    pago: somaAte(pagoAll, corteMes),
    prev: somaAte(vencerAll, corteMes),
    pat: patAte(corteMes),
  };

  // Retirada dos sócios: entra na projeção como saída no dia da transferência.
  // Se o Pix já saiu (baixa automática pelo extrato), o dinheiro já saiu do
  // saldo do Inter — aí não entra de novo, senão conta dobrado.
  const distribuicaoPaga = (distrib?.realizado.total ?? 0) > 0;
  const saidaDistribuicao =
    distrib && !distribuicaoPaga && distrib.valor > 0 && distrib.dataDistribuicao >= p.hoje
      ? [
          {
            dia: distrib.dataDistribuicao,
            valor: distrib.valor,
            nome: `Distribuição sócios${distrib.fechado ? "" : " (prévia)"}`,
          },
        ]
      : [];

  // Saída cadastrada que já está agendada no Inter (mesmo valor, até 5% ou
  // R$ 500, e data a até 15 dias) é o mesmo pagamento: fica só o agendamento,
  // senão conta dobrado. Ex.: o Simples de 10/2026 previsto pra 20/11 e o
  // agendado no Inter pro dia útil seguinte (23/11).
  const diasEntre = (a: string, b: string) =>
    Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
  const agendadasNoInter = new Set(
    p.saidasProgramadas
      .filter((s) =>
        inter.saidas.some(
          (a) =>
            diasEntre(a.data, s.data) <= 15 &&
            Math.abs(a.valor - s.valor) <= Math.min(s.valor * 0.05, 500)
        )
      )
      .map((s) => s.id)
  );
  const programadas = p.saidasProgramadas.filter((s) => !agendadasNoInter.has(s.id));

  // Só na curva: o que a prévia do mês que vem estima pros meses que ainda não
  // têm linha (fatura da Meta, Simples) e a própria prévia do mês que vem.
  // Sem isso a linha subia reto depois da última conta cadastrada, como se
  // março não tivesse fatura nenhuma. A distribuição deste mês já está acima.
  const saidasEstimadas = proxima
    ? [
        ...proxima.extras
          .filter((e) => e.tipo !== "distribuicao" && e.dia >= p.hoje)
          .map((e) => ({ dia: e.dia, valor: e.valor, nome: `${e.descricao} (estimativa)` })),
        ...(proxima.status.valor > 0 &&
        (!distrib || proxima.status.dataDistribuicao > distrib.dataDistribuicao)
          ? [
              {
                dia: proxima.status.dataDistribuicao,
                valor: proxima.status.valor,
                nome: "Distribuição sócios (prévia do mês seguinte)",
              },
            ]
          : []),
      ]
    : [];

  // saídas previstas = agendados no Inter (boletos/pagamentos) + manuais
  //                    + a retirada dos sócios
  const saidasFuturas = [
    ...inter.saidas.map((s) => ({ dia: s.data, valor: s.valor })),
    ...programadas.map((s) => ({ dia: s.data, valor: s.valor })),
    ...saidaDistribuicao.map((s) => ({ dia: s.dia, valor: s.valor })),
  ];
  const saidasMes = Math.round(
    saidasFuturas.filter((s) => s.dia <= corteMes).reduce((a, s) => a + s.valor, 0)
  );
  const interTotal = Math.round(inter.saidas.reduce((a, s) => a + s.valor, 0));
  const saldoFimMes = Math.round(disponivel + mes.pago + mes.prev + mes.pat - saidasMes);

  const emDias = (iso: string) => {
    const n = Math.round(
      (Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${p.hoje}T12:00:00Z`)) / 86_400_000
    );
    return n <= 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`;
  };

  const lagLabel = Object.entries(p.lags)
    .map(([m, d]) => `${(METODO_LABEL[m] ?? m).toLowerCase()} ~${Math.round(d)}d`)
    .join(" · ");

  const atualizado = new Date().toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Provisão de caixa"
          subtitle="Quanto já caiu (Inter + Eduzz + Asaas) e quando o resto libera"
        />
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link
            href="/financeiro/patrocinios"
            className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            Patrocínios (US$)
          </Link>
          <Link
            href="/financeiro"
            className="rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            ← Financeiro
          </Link>
        </div>
      </div>
      <DemoBanner show={isDemo} />

      {politica && distrib && (
        <SeletorDistribuicao
          opcoes={[
            {
              label: `${nomeDoMes(distrib.dataDistribuicao)} (${shortDate(distrib.dataDistribuicao)})`,
              href: "/financeiro/provisao",
              ativo: !verProximo,
            },
            {
              label: `${nomeDoMes(proximoMes(distrib.dataDistribuicao))} (prévia)`,
              href: "/financeiro/provisao?dist=proximo",
              ativo: verProximo,
            },
          ]}
        />
      )}

      {verProximo && proxima && politicaProxima ? (
        <CardDistribuicao
          p={politicaProxima}
          d={proxima.status}
          projecao={{ extras: proxima.extras, cofreExtra: proxima.cofreExtra }}
        />
      ) : (
        <>
          {verProximo && (
            <div className="mb-2 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              Não consegui calcular a prévia do mês que vem agora. Mostrando a deste mês.
            </div>
          )}
          {politica && <CardDistribuicao p={politica} d={distrib} />}
        </>
      )}

      {/* O saldo do Asaas acima não fica parado lá: a raspagem traz pro Inter. */}
      <div className="mb-4">
        <CardRaspagem />
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-2">
        <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-white/10 shadow-sm p-4">
          <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
            Disponível agora
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1 text-slate-900 dark:text-zinc-100">
            {brl(disponivel)}
          </div>
          <div className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            Inter {brl(p.saldoInter)}
            {saldoEduzz != null ? (
              <>
                {" "}
                · Eduzz {brl(saldoEduzz)}
                {p.saldoEduzzExtrato != null ? (
                  <> (extrato)</>
                ) : (
                  p.liberadoDesdeAncora > 0 && p.saldoEduzzAncora && (
                    <> ({brl(p.saldoEduzzAncora.valor)} em {shortDate(p.saldoEduzzAncora.informadoEm.slice(0, 10))} + {brl(p.liberadoDesdeAncora)} liberados)</>
                  )
                )}
              </>
            ) : (
              <> · Eduzz não informado</>
            )}
            {asaas.ok && <> · Asaas {brl(asaas.saldo)}</>}
            {p.saquesTransitoTotal > 0 && (
              <> · a caminho do Inter {brl(p.saquesTransitoTotal)} (saque da Eduzz)</>
            )}
          </div>
          {p.saldoEduzzExtrato == null && (
            <div className="mt-1.5">
              <SaldoEduzzForm atual={p.saldoEduzzAncora?.valor ?? null} />
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-white/10 shadow-sm p-4">
          <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
            A liberar {asaas.ok ? "(Eduzz + Asaas)" : "(Eduzz)"}
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {brl(aLiberarTotal)}
          </div>
          <div className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            {aLiberarCobrancas} cobranças pagas, ainda não creditadas
          </div>
        </div>

        <div className="rounded-xl border border-violet-300 dark:border-zinc-300/30 bg-violet-50/60 dark:bg-violet-500/[0.06] shadow-sm p-4">
          <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
            Entra em 30 dias
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1 text-slate-900 dark:text-zinc-100">
            {brl(d30.pago + d30.prev + d30.pat)}
          </div>
          <div className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            <span className="text-emerald-600 dark:text-emerald-400">{brl(d30.pago)}</span> já pago ·{" "}
            <span className="text-amber-600 dark:text-amber-400">{brl(d30.prev)}</span> a vencer (previsão)
            {d30.pat > 0 && <> · {brl(d30.pat)} patrocínio faturado (US$)</>}
          </div>
        </div>

        <div className="rounded-xl border border-violet-300 dark:border-zinc-300/30 bg-violet-50/60 dark:bg-violet-500/[0.06] shadow-sm p-4">
          <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
            Entra até o fim de {mesCap}
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1 text-slate-900 dark:text-zinc-100">
            {brl(mes.pago + mes.prev + mes.pat)}
          </div>
          <div className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            <span className="text-emerald-600 dark:text-emerald-400">{brl(mes.pago)}</span> já pago ·{" "}
            <span className="text-amber-600 dark:text-amber-400">{brl(mes.prev)}</span> a vencer (previsão)
            {mes.pat > 0 && <> · {brl(mes.pat)} patrocínio faturado (US$)</>}
          </div>
        </div>
      </div>

      <p className="mb-2 text-xs text-slate-400 dark:text-zinc-500">
        Valores líquidos (taxas da Eduzz e do Asaas já descontadas).
      </p>

      {!asaas.ok && "erro" in asaas && asaas.erro && (
        <div className="mb-4 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          Asaas fora da conta: {asaas.erro} Os números mostram só Eduzz + Inter por enquanto.
        </div>
      )}

      <Card title="Curva de caixa projetada · próximos 60 dias" className="mb-4">
        <CashCurveChart
          hoje={p.hoje}
          disponivel={disponivel}
          entradas={[
            ...pagoAll.map((d) => ({
              dia: d.dia,
              valor: d.valor,
              nome: `Liberações pagas · ${d.cobrancas} cobrança${d.cobrancas === 1 ? "" : "s"}`,
            })),
            ...vencerAll.map((d) => ({
              dia: d.dia,
              valor: d.valor,
              nome: `A vencer (previsão) · ${d.cobrancas}`,
            })),
            ...patAbertas.map((i) => ({
              dia: i.dia,
              valor: i.aReceber,
              nome: `Patrocínio ${i.invoice} · ${i.cliente} (US$ ${i.valorUsd.toLocaleString("pt-BR")})`,
            })),
          ]}
          saidas={[
            ...inter.saidas.map((s) => ({ dia: s.data, valor: s.valor, nome: s.descricao })),
            ...programadas.map((s) => ({
              dia: s.data,
              valor: s.valor,
              nome: s.prevista ? `${s.descricao} (previsão)` : s.descricao,
            })),
            ...saidaDistribuicao,
            ...saidasEstimadas,
          ]}
          evento={EVENTO}
          projecao={politica?.projecao ?? null}
          colchao={
            politica
              ? {
                  valor: politica.colchaoExigido,
                  label:
                    politica.cofreAntes >= politica.pisoOperacional
                      ? "cofre acumulado"
                      : "piso operacional",
                }
              : undefined
          }
        />
        <p className="mt-2 text-xs text-slate-400 dark:text-zinc-500">
          {politica?.projecao ? (
            <>
              Saldo dia a dia = disponível agora + liberações já vendidas
              {patAbertas.length > 0 && " + patrocínio faturado (invoices em dólar já enviadas, no câmbio do dia)"}
              {" "}+ vendas novas na média
              ({brl(politica.projecao.novaPorDia * 30)}/mês: Pix/boleto entra na hora, cartão só
              depois de {politica.projecao.novaLagDias} dias) + TMB − gasto de rotina (
              {brl(politica.projecao.rotinaPorDia * 30)}/mês) − saídas previstas. É a mesma conta
              da distribuição. A tracejada cinza é o teste de estresse: se não entrar mais nenhuma
              venda. A tracejada laranja é o colchão que a política exige (o maior entre o piso
              operacional e o cofre acumulado); se o saldo se aproxima dela, antecipe recebíveis ou
              reagende saídas antes do vale.
            </>
          ) : (
            <>
              Saldo dia a dia = disponível agora + liberações previstas − saídas previstas (sem
              vendas novas, TMB nem gasto de rotina: a política de distribuição não respondeu). A
              tracejada é o colchão que a política de caixa exige.
            </>
          )}
          {saidaDistribuicao.length > 0 && distrib && (
            <>
              {" "}
              O degrau de {shortDate(distrib.dataDistribuicao)} é a retirada dos sócios
              ({brl(distrib.valor)}
              {distrib.fechado ? ", cravada" : ", prévia — muda até " + shortDate(distrib.dataFechamento)}).
            </>
          )}
          {saidasEstimadas.length > 0 && (
            <>
              {" "}Depois da última conta cadastrada, a curva usa as estimativas da prévia do mês
              seguinte (fatura da Meta e Simples dos meses sem linha, e a própria prévia).
            </>
          )}
        </p>
      </Card>

      <Card title="Linha do tempo de liberação" className="mb-4">
        <ProvisaoTimeline
          pago={pagoAll}
          vencer={vencerAll}
          disponivel={disponivel}
          hoje={p.hoje}
          saidas={saidasFuturas}
        />
      </Card>

      <Card title={`Liberações confirmadas — pago (${brl(aLiberarTotal)})`} className="mb-4">
        {pagoAll.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Nada pago aguardando liberação no momento — todo o dinheiro recebido já está disponível.
          </p>
        ) : (
          <ProvisaoRows dias={pagoAll} hoje={p.hoje} tone="emerald" />
        )}
      </Card>

      {vencerAll.length > 0 && (
        <Card title={`A vencer — previsão (${brl(aVencerTotal)})`} className="mb-4">
          <p className="mb-3 text-xs text-slate-400 dark:text-zinc-500">
            Cobranças ainda não pagas ({aVencerCobrancas}), assumindo pagamento no vencimento.
            Eduzz: mediana real por método ({lagLabel}).
            {asaas.ok && (
              <> Asaas: parcelas lidas de hora em hora, Pix no vencimento, boleto 1 dia depois, cartão +30d.</>
            )}
          </p>
          <ProvisaoRows dias={vencerAll} hoje={p.hoje} tone="amber" />
        </Card>
      )}

      <Card title="Saídas previstas" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3 mb-4">
          <div>
            <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
              Agendado no Inter (60 dias)
            </div>
            <div className="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
              {brl(interTotal)}
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
              Sai até o fim de {mesCap}
            </div>
            <div className="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
              {brl(saidasMes)}
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-widest">
              Saldo projetado fim de {mesCap}
            </div>
            <div
              className={`text-lg font-bold tabular-nums ${saldoFimMes >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
            >
              {brl(saldoFimMes)}
            </div>
            <div className="text-[11px] text-slate-400 dark:text-zinc-500">
              disponível + entra no mês − saídas previstas
            </div>
          </div>
        </div>

        {!inter.ok && (
          <div className="mb-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            Não consegui listar os pagamentos agendados no Inter
            {"erro" in inter && inter.erro ? <> ({inter.erro})</> : null}. Se a integração ainda
            não tem a permissão, habilite o escopo <strong>Pagamento de boletos (consulta)</strong>{" "}
            na aplicação do Internet Banking PJ. Enquanto isso, cadastre as saídas na mão abaixo.
          </div>
        )}

        {inter.saidas.length > 0 && (
          <div className="mb-3 space-y-2">
            {inter.saidas.map((s, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    {s.descricao}
                  </div>
                  <div className="text-xs text-slate-400 dark:text-zinc-500">
                    {shortDate(s.data)} · {emDias(s.data)} ·{" "}
                    <span className="rounded bg-slate-100 dark:bg-white/10 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                      agendado no Inter
                    </span>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  − {brl(s.valor)}
                </span>
              </div>
            ))}
          </div>
        )}

        <SaidasProgramadas
          saidas={p.saidasProgramadas}
          pagas={p.saidasPagas}
          hoje={p.hoje}
          agendadasNoInter={[...agendadasNoInter]}
        />
      </Card>

      <p className="mt-4 text-xs text-slate-400 dark:text-zinc-500">
        Liberações pagas usam o creditDate exato da Eduzz e o estimatedCreditDate do Asaas.
        Datas com ~ são previsão: pagamento no vencimento + prazo mediano do método
        ({lagLabel}, medidos nos últimos 120 dias na Eduzz; no Asaas, cartão ~30d e Pix/boleto ~1d).
        {p.saldoEduzzExtrato != null ? (
          <>O saldo Eduzz é a soma do extrato completo (vendas − reembolsos − saques − tarifas), sincronizado a cada 2h.{" "}</>
        ) : (
          <>O saldo Eduzz é informado manualmente e corrigido com o que liberou desde então.{" "}</>
        )}
        Saídas previstas: boletos do Inter pela data de vencimento (60 dias à frente; boleto do DDA
        entra no dia em que vence) + saídas cadastradas na mão. Previsão cujo pagamento já apareceu
        no extrato sai do saldo projetado sozinha. Atualizado {atualizado}.
      </p>
    </div>
  );
}
