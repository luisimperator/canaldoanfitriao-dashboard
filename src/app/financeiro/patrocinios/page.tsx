import Link from "next/link";
import { supabaseConfigured } from "@/lib/data";
import { brl, shortDate } from "@/lib/format";
import { cambioFmt, usd } from "@/lib/patrocinio";
import { getPatrocinioCompleto } from "@/lib/patrocinio-server";
import { Card, DemoBanner, PageHeader } from "@/components/ui";
import { CadastroInvoice, InvoicesAbertas, InvoicesRecebidas } from "@/components/Patrocinios";

export const dynamic = "force-dynamic";

// Patrocínio em dólar (PriceLabs, Guesty): cadastro das invoices enviadas e
// baixa quando o resgate da conta global cai no Inter. O que está em aberto
// entra na Provisão de caixa e na distribuição (migrações 0195/0196).

export default async function PatrociniosPage() {
  const isDemo = !supabaseConfigured();
  const pat = await getPatrocinioCompleto();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const emAberto = pat?.invoices.filter((i) => i.aReceber > 0) ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Patrocínios em dólar"
          subtitle="Invoices enviadas que a provisão de caixa e a distribuição já contam"
        />
        <Link
          href="/financeiro/provisao"
          className="shrink-0 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-white/5"
        >
          ← Provisão de caixa
        </Link>
      </div>
      <DemoBanner show={isDemo} />

      {!pat ? (
        <Card title="Sem dados">
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Não consegui ler as invoices agora. A tela precisa do Supabase configurado.
          </p>
        </Card>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-300/70 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/[0.06] p-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-slate-500 dark:text-zinc-400">
                Na provisão
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                {brl(pat.total)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {emAberto.length} invoice{emAberto.length === 1 ? "" : "s"} em aberto ·{" "}
                {usd(emAberto.reduce((a, i) => a + i.valorUsd, 0))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-surface p-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-slate-500 dark:text-zinc-400">
                Câmbio de hoje
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                {cambioFmt(pat.cambio)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {pat.ptax != null && pat.ptaxDia
                  ? `PTAX de venda de ${shortDate(pat.ptaxDia)} (${cambioFmt(pat.ptax)})`
                  : "PTAX indisponível"}
                {pat.desagioPct != null && <> − {pat.desagioPct.toLocaleString("pt-BR")}% de deságio</>}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-surface p-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-widest text-slate-500 dark:text-zinc-400">
                Deságio da última conversão
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                {pat.desagioPct != null ? `${pat.desagioPct.toLocaleString("pt-BR")}%` : "—"}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {pat.refInvoice && pat.refValorUsd != null && pat.refRecebidoBrl != null && pat.refRecebidoEm
                  ? `${pat.refInvoice}: ${usd(pat.refValorUsd)} viraram ${brl(pat.refRecebidoBrl)} em ${shortDate(pat.refRecebidoEm)} (PTAX ${cambioFmt(pat.refPtax)})`
                  : "Nenhuma invoice recebida com valor informado ainda"}
              </div>
            </div>
          </div>

          <Card title="Em aberto" className="mb-4">
            <InvoicesAbertas invoices={pat.invoices} resgates={pat.resgates} hoje={hoje} />
            <p className="mt-3 text-xs text-slate-500 dark:text-zinc-400">
              Data prevista = data do e-mail de envio + prazo do contrato (PriceLabs: até 15 dias da
              invoice; Guesty: até 30 dias da publicação e da aprovação), ou a data de pagamento que
              o cliente informou. Fim de semana passa pro próximo dia útil; vencida e ainda não
              convertida segue contando pra amanhã. Quando o &ldquo;Resgate — Global Account&rdquo;
              cai no Inter, a invoice sai da conta sozinha (na ordem da data prevista); marque como
              recebida pra registrar o deságio real daquela conversão. O IOF da conversão (0,38%)
              sai à parte e não está descontado aqui.
            </p>
          </Card>

          <Card title="Cadastrar invoice enviada" className="mb-4">
            <CadastroInvoice cambio={pat.cambio} hoje={hoje} />
          </Card>

          {pat.recebidas.length > 0 && (
            <Card title="Recebidas" className="mb-4">
              <InvoicesRecebidas recebidas={pat.recebidas} />
            </Card>
          )}
        </>
      )}
    </div>
  );
}
