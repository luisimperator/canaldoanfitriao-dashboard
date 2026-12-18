import Link from "next/link";
import type { PoliticaDistribuicao } from "@/lib/politica-distribuicao";
import type { DistribuicaoStatus, SaidaExtraProjecao } from "@/lib/distribuicao";
import { cambioFmt, usd, type InvoicePatrocinio, type Patrocinio } from "@/lib/patrocinio";
import { brl, shortDate } from "@/lib/format";
import { FecharDistribuicao } from "@/components/FecharDistribuicao";

// Card da distribuição: o bolo livre, as duas fatias (cofre e sócios), o
// rateio por sócio e o quanto falta pra meta do cofre.
//
// O número grande NÃO é fechado no começo do mês: fica recalculando com o
// caixa real (patrocínio que entra dia 7 conta no dia 10) e só crava no dia
// útil anterior à transferência. Depois que o Pix sai, o extrato dá baixa.

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

export function CardDistribuicao({
  p,
  d,
  projecao,
}: {
  p: PoliticaDistribuicao;
  d?: DistribuicaoStatus | null;
  /** Prévia do mês que vem: o que ela desconta além da provisão. */
  projecao?: { extras: SaidaExtraProjecao[]; cofreExtra: number } | null;
}) {
  const progresso = Math.max(0, Math.min(100, p.progressoMeta ?? 0));
  const faltaMeta = Math.max(0, p.metaValor - p.cofreDepois);
  const jaPassou = p.dataDistribuicao < p.hoje;
  const cofreMandaNoColchao = p.cofreAntes >= p.pisoOperacional;

  const pago = !projecao && (d?.realizado.total ?? 0) > 0;
  const cravado = !projecao && Boolean(d?.fechado);
  const valor = d?.valor ?? p.aDistribuir;
  // Depois de cravado o vivo continua andando — mostra a diferença.
  const drift = cravado && d ? d.valorVivo - d.valor : 0;
  // O caixa livre sai do menor saldo do horizonte; quando o vale não é o dia
  // da distribuição, a linha do vale aparece pra conta fechar na tela.
  const valeAntesDaData = p.menorCaixaDoPeriodo < p.caixaNaData - 1;
  const faltaProColchao = Math.max(0, p.colchaoExigido - p.menorCaixaDoPeriodo);
  const distribuicaoAnterior = projecao?.extras.find((e) => e.tipo === "distribuicao");
  const outrasSaidas = projecao?.extras.filter((e) => e.tipo !== "distribuicao") ?? [];

  return (
    <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50/60 dark:bg-emerald-500/[0.07] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
              Distribuição de {shortDate(d?.dataDistribuicao ?? p.dataDistribuicao)}
              {jaPassou && !pago && " (já passou)"}
            </span>
            {projecao ? (
              <Selo tom="violet">projeção — muda todo dia</Selo>
            ) : pago ? (
              <Selo tom="emerald">
                paga{d?.realizado.primeiraData ? ` em ${shortDate(d.realizado.primeiraData)}` : ""}
              </Selo>
            ) : cravado ? (
              <Selo tom="violet">cravada</Selo>
            ) : (
              <Selo tom="amber">prévia — ainda mexe</Selo>
            )}
          </div>

          <div className="mt-1 text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {brl(pago ? (d?.realizado.total ?? valor) : valor)}
          </div>

          <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            {pct(1 - p.percentualReserva)} do caixa livre · os outros{" "}
            {pct(p.percentualReserva)} ({brl(p.vaiProCofre)}) vão pro cofre
            {d && d.sobraArredondamento > 0 && !pago && (
              <>
                {" "}
                · redondo pra baixo ({brl(d.valorBruto)} − {brl(d.sobraArredondamento)} que
                ficam na conta)
              </>
            )}
          </div>

          {d && !pago && (
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
              {projecao ? (
                <>
                  Conta de hoje pro mês que vem, já descontando
                  {distribuicaoAnterior ? (
                    <>
                      {" "}
                      a distribuição de {shortDate(distribuicaoAnterior.dia)} (
                      {brl(distribuicaoAnterior.valor)})
                    </>
                  ) : (
                    <> a distribuição deste mês (já paga)</>
                  )}
                  {outrasSaidas.length > 0 && <> e as contas que ainda não estão na provisão (abaixo)</>}.
                  Vira a prévia oficial depois de{" "}
                  {distribuicaoAnterior ? shortDate(distribuicaoAnterior.dia) : "a distribuição deste mês"}{" "}
                  e crava em <strong>{shortDate(d.dataFechamento)}</strong>.
                </>
              ) : cravado ? (
                <>
                  {/* Quem cravou não aparece (pedido do Fernando, 09/11). */}
                  Cravada em {shortDate((d.fechadoEm ?? "").slice(0, 10))}.
                  {Math.abs(drift) >= 1 && (
                    <>
                      {" "}
                      Pelo caixa de agora daria {brl(d.valorVivo)} ({drift > 0 ? "+" : ""}
                      {brl(drift)}) — vale o valor cravado.
                    </>
                  )}
                </>
              ) : (
                <>
                  Ainda em aberto: recalcula sozinho até{" "}
                  <strong>{shortDate(d.dataFechamento)} às 20h50</strong> (dia útil anterior à
                  transferência). Tudo que entrar até lá aumenta o bolo.
                </>
              )}
            </div>
          )}
        </div>

        <div className="min-w-[220px] flex-1 sm:max-w-xs">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-slate-500 dark:text-zinc-400">Cofre</span>
            <span className="font-semibold tabular-nums text-slate-700 dark:text-zinc-200">
              {brl(p.cofreDepois)}{" "}
              <span className="font-normal text-slate-400 dark:text-zinc-500">
                de {brl(p.metaValor)}
              </span>
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400"
              style={{ width: `${progresso}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-400 dark:text-zinc-500">
            {faltaMeta > 0 ? <>faltam {brl(faltaMeta)} · {progresso.toFixed(1)}%</> : "meta atingida"}
          </div>
        </div>
      </div>

      {/* Rateio entre os sócios */}
      {d && d.socios.length > 0 && (
        <div className="mt-4 grid gap-2 border-t border-emerald-200/70 dark:border-emerald-500/20 pt-3 sm:grid-cols-2">
          {d.socios.map((s) => {
            const sPago = s.pago > 0;
            return (
              <div
                key={s.id}
                className="rounded-lg border border-emerald-200/70 dark:border-emerald-500/20 bg-white/70 dark:bg-white/[0.03] px-3 py-2.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
                    {s.nome}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                    {pct(s.percentual)}
                  </span>
                </div>
                <div className="mt-0.5 text-xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                  {brl(sPago ? s.pago : s.valor)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                  {sPago ? (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      ✓ transferido{s.pagoEm ? ` em ${shortDate(s.pagoEm)}` : ""}
                    </span>
                  ) : (
                    s.destino
                  )}
                </div>
                {/* Sócio que não retirou tudo deixou o resto de giro na empresa */}
                {sPago && s.valor - s.pago > 1 && (
                  <div className="mt-1 text-[11px] text-violet-600 dark:text-zinc-100">
                    deixou {brl(s.valor - s.pago)} na empresa (cota era {brl(s.valor)})
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Como se chega no número */}
      <div className="mt-4 grid gap-x-6 gap-y-1.5 border-t border-emerald-200/70 dark:border-emerald-500/20 pt-3 text-xs sm:grid-cols-2">
        <Linha
          rotulo={`Caixa projetado em ${shortDate(p.dataDistribuicao)}`}
          valor={brl(p.caixaNaData)}
        />
        {valeAntesDaData && (
          <Linha
            rotulo={`Menor saldo até ${shortDate(p.horizonte)} (em ${shortDate(p.diaDoVale)})`}
            valor={brl(p.menorCaixaDoPeriodo)}
          />
        )}
        <Linha
          rotulo={
            cofreMandaNoColchao
              ? "− Colchão (cofre já acumulado)"
              : "− Piso operacional (giro)"
          }
          valor={`− ${brl(p.colchaoExigido)}`}
          tom="rose"
        />
        <Linha
          rotulo={faltaProColchao > 0 ? `= Caixa livre (faltam ${brl(faltaProColchao)} pro colchão)` : "= Caixa livre"}
          valor={brl(p.disponivelTotal)}
          forte
        />
        <Linha
          rotulo={`− Cofre (${pct(p.percentualReserva)})`}
          valor={`− ${brl(p.vaiProCofre)}`}
          tom="rose"
        />
      </div>

      {/* De onde sai o saldo do vale — a receita projetada à vista
          (Fernando, 28/11: "alguma receita vai existir"). */}
      {p.composicao && p.composicao.dia && (
        <div className="mt-3 border-t border-emerald-200/70 dark:border-emerald-500/20 pt-3">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
            De onde sai o saldo de {shortDate(p.composicao.dia)} (daqui a {p.composicao.dias}{" "}
            dia{p.composicao.dias === 1 ? "" : "s"})
          </div>
          <div className="space-y-1 text-xs">
            <Linha rotulo="Caixa de hoje (Inter + Eduzz + Asaas)" valor={brl(p.composicao.caixaHoje)} />
            <Linha
              rotulo="+ Já vendido, ainda vai cair (Eduzz + Asaas)"
              valor={`+ ${brl(p.composicao.entradasContratadas)}`}
            />
            {p.composicao.entradasAsaas > 0 && (
              <div className="-mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                desses, {brl(p.composicao.entradasAsaas)} são parcelas do Asaas (boleto parcelado e
                cartão)
              </div>
            )}
            {p.composicao.entradasPatrocinio > 0 && (
              <PatrocinioFaturado
                total={p.composicao.entradasPatrocinio}
                invoices={p.composicao.patrocinioInvoices}
                pat={p.patrocinio ?? null}
              />
            )}
            <div className="-mx-2 rounded-md bg-emerald-100/70 dark:bg-emerald-500/10 px-2 py-1">
              <Linha
                rotulo="+ Vendas novas projetadas"
                valor={`+ ${brl(p.composicao.vendasNovas)}`}
                tom="emerald"
              />
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                {brl((p.entradaNovaPorDia ?? 0) * 30)}/mês ·{" "}
                {pct(p.composicao.fatorReceitaNova)} do que a Eduzz liberou por dia nos últimos
                60 dias ({brl(p.composicao.ritmoCreditoDia)}/dia) — conservador de propósito
                {p.composicao.novaLagDias > 0 && (
                  <>
                    {" "}· no prazo de cada método: Pix/boleto ({pct(p.composicao.novaFracaoRapida)}) entra
                    na hora, cartão ({pct(1 - p.composicao.novaFracaoRapida)}) só depois de{" "}
                    {p.composicao.novaLagDias} dias — o cartão já vendido está em &ldquo;ainda vai cair&rdquo;
                  </>
                )}
              </div>
            </div>
            {p.composicao.tmb > 0 && (
              <Linha
                rotulo={
                  p.composicao.tmbRetratoEm
                    ? `+ TMB (saldo ${brl(p.composicao.tmbSaldo)} + previsão ${brl(p.composicao.tmbPrevisao)}${
                        p.composicao.tmbMedia > 0 ? ` + média ${brl(p.composicao.tmbMedia)}` : ""
                      } · painel da TMB em ${new Date(p.composicao.tmbRetratoEm).toLocaleString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })})`
                    : "+ TMB (média dos últimos 90 dias)"
                }
                valor={`+ ${brl(p.composicao.tmb)}`}
              />
            )}
            <Linha
              rotulo="− Gasto do dia a dia (mediana dos últimos 3 meses)"
              valor={`− ${brl(p.composicao.rotina)}`}
              tom="rose"
            />
            <Linha
              rotulo="− Contas na provisão (Meta, Simples, boletos)"
              valor={`− ${brl(p.composicao.saidasProvisao)}`}
              tom="rose"
            />
            {p.composicao.saidasExtras > 0 && (
              <Linha
                rotulo="− Contas que a prévia acrescenta (abaixo)"
                valor={`− ${brl(p.composicao.saidasExtras)}`}
                tom="rose"
              />
            )}
            <Linha rotulo={`= Saldo em ${shortDate(p.composicao.dia)}`} valor={brl(p.composicao.saldo)} forte />
          </div>
        </div>
      )}

      {/* Prévia do mês que vem: o que entra na conta além da provisão */}
      {projecao && projecao.extras.length > 0 && (
        <div className="mt-3 border-t border-emerald-200/70 dark:border-emerald-500/20 pt-3">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
            Além do que já está na provisão, a projeção desconta:
          </div>
          <div className="space-y-1 text-xs">
            {projecao.extras.map((e, i) => (
              <Linha
                key={i}
                rotulo={`${shortDate(e.dia)} · ${e.descricao}`}
                valor={`− ${brl(e.valor)}`}
                tom="rose"
              />
            ))}
          </div>
          {projecao.cofreExtra > 0 && (
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
              O cofre já conta os {brl(projecao.cofreExtra)} que a distribuição deste mês guarda.
            </div>
          )}
        </div>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-500">
        O caixa livre é o <strong>menor saldo</strong> projetado entre{" "}
        {shortDate(p.dataDistribuicao)} e {shortDate(p.horizonte)} (o vale cai em{" "}
        {shortDate(p.diaDoVale)}, com {brl(p.menorCaixaDoPeriodo)}), já descontadas as contas
        do período — inclusive a fatura do Meta do mês que vem.{" "}
        {faltaProColchao > 0
          ? `Nesse cenário o saldo fica ${brl(faltaProColchao)} abaixo do colchão, então não sobra nada pra distribuir.`
          : "Tirar esse valor não fura o colchão em nenhum dia."}
        {p.entradaTmbPorDia > 0 && !p.composicao?.tmbRetratoEm && (
          <>
            {" "}
            A TMB entra pela média do que ela pagou nos últimos 90 dias (
            {brl(p.entradaTmbPorDia * 30)}/mês).
          </>
        )}
        {p.saidasVencidas > 0 && (
          <>
            {" "}
            Conta vencida que ainda não apareceu no extrato continua descontada (
            {brl(p.saidasVencidas)}).
          </>
        )}
        {!cofreMandaNoColchao && (
          <>
            {" "}
            Enquanto o cofre for menor que o piso de {brl(p.pisoOperacional)}, quem trava o
            saque é o piso — guardar não custa distribuição neste momento.
          </>
        )}
        {projecao && (
          <>
            {" "}
            A fatura da Meta sem linha na provisão sai pelo ritmo de gasto dos últimos 7 dias (com
            o imposto das últimas faturas) e o Simples sobre as mesmas vendas projetadas acima; os
            dois viram valor real quando a Meta fatura e o mês fecha.
          </>
        )}
        {d && !pago && !cravado && !projecao && (
          <>
            {" "}
            O valor crava em {shortDate(d.dataFechamento)} e a transferência sai em{" "}
            {shortDate(d.dataDistribuicao)}; quando o Pix cair pros sócios (±5 dias da data),
            a baixa é automática pelo extrato.
          </>
        )}
      </p>

      {d?.podeFechar && !pago && <FecharDistribuicao valor={d.valorVivo} />}
    </div>
  );
}

function Selo({
  tom,
  children,
}: {
  tom: "emerald" | "amber" | "violet";
  children: React.ReactNode;
}) {
  const cor =
    tom === "emerald"
      ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : tom === "violet"
        ? "bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-zinc-100"
        : "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300";
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${cor}`}>
      {children}
    </span>
  );
}

// "+ Patrocínio faturado": invoice em dólar já enviada que cai até o vale, no
// câmbio do dia (Fernando, 18/12: "com base em fato e sem estimativa").
function PatrocinioFaturado({
  total,
  invoices,
  pat,
}: {
  total: number;
  invoices: InvoicePatrocinio[];
  pat: Patrocinio | null;
}) {
  const th = "px-1.5 py-1 text-left font-medium";
  const td = "px-1.5 py-1 tabular-nums whitespace-nowrap";
  return (
    <div>
      <Linha rotulo="+ Patrocínio faturado (invoices enviadas)" valor={`+ ${brl(total)}`} />
      {/* celular: uma invoice por bloco (a tabela cortava câmbio e R$) */}
      <div className="mt-1 space-y-1 sm:hidden">
        {invoices.map((i) => (
          <div
            key={i.id}
            className="rounded-md border border-emerald-200/70 dark:border-white/10 px-2 py-1 text-[11px] text-slate-600 dark:text-zinc-300"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span>
                <span className="font-medium text-slate-800 dark:text-zinc-100">{i.invoice}</span> ·{" "}
                {i.cliente} · {usd(i.valorUsd)}
              </span>
              <span className="tabular-nums text-slate-800 dark:text-zinc-100">{brl(i.aReceber)}</span>
            </div>
            <div className="text-slate-500 dark:text-zinc-400">
              envio {shortDate(i.dataEnvio)} · prevista {shortDate(i.dataPrevista)}
              {i.dataInformada ? " (informada)" : ""}
              {i.dia !== i.dataPrevista ? ` · atrasada, conta ${shortDate(i.dia)}` : ""} · câmbio{" "}
              {cambioFmt(i.cambio)}
              {i.abatido > 0 ? ` · já caiu ${brl(i.abatido)}` : ""}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 hidden overflow-x-auto rounded-md border border-emerald-200/70 dark:border-white/10 sm:block">
        <table className="w-full text-[11px] text-slate-600 dark:text-zinc-300">
          <thead className="bg-emerald-50/70 dark:bg-white/[0.03] text-slate-500 dark:text-zinc-400">
            <tr>
              <th className={th}>Invoice</th>
              <th className={th}>Cliente</th>
              <th className={`${th} text-right`}>US$</th>
              <th className={th}>Envio</th>
              <th className={th}>Prevista</th>
              <th className={`${th} text-right`}>Câmbio</th>
              <th className={`${th} text-right`}>R$</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id} className="border-t border-emerald-100 dark:border-white/5">
                <td className={`${td} font-medium text-slate-800 dark:text-zinc-100`}>{i.invoice}</td>
                <td className={td}>{i.cliente}</td>
                <td className={`${td} text-right`}>{usd(i.valorUsd).replace("US$ ", "")}</td>
                <td className={td}>{shortDate(i.dataEnvio)}</td>
                <td className={td}>
                  {shortDate(i.dataPrevista)}
                  {i.dataInformada ? " (informada)" : ""}
                  {i.dia !== i.dataPrevista ? ` · atrasada, conta ${shortDate(i.dia)}` : ""}
                </td>
                <td className={`${td} text-right`}>{cambioFmt(i.cambio)}</td>
                <td className={`${td} text-right text-slate-800 dark:text-zinc-100`}>
                  {brl(i.aReceber)}
                  {i.abatido > 0 && (
                    <span className="text-slate-400 dark:text-zinc-500"> (já caiu {brl(i.abatido)})</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
        {pat?.ptax != null && pat.ptaxDia ? (
          <>
            Câmbio = PTAX de venda de {shortDate(pat.ptaxDia)} ({cambioFmt(pat.ptax)})
            {pat.desagioPct != null && pat.refInvoice ? (
              <>
                {" "}− {pat.desagioPct.toLocaleString("pt-BR")}% de deságio, o da última conversão
                ({pat.refInvoice}
                {pat.refValorUsd != null && pat.refRecebidoBrl != null && pat.refRecebidoEm
                  ? `: ${usd(pat.refValorUsd)} viraram ${brl(pat.refRecebidoBrl)} em ${shortDate(pat.refRecebidoEm)}`
                  : ""}
                )
              </>
            ) : null}
            . Prevista = envio + prazo do contrato (ou a data que o cliente informou), no dia útil.
            Sai da conta sozinha quando o resgate da conta global cai no Inter.{" "}
          </>
        ) : (
          <>Sai da conta sozinha quando o resgate da conta global cai no Inter. </>
        )}
        <Link
          href="/financeiro/patrocinios"
          className="font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-300"
        >
          Cadastrar invoice →
        </Link>
      </div>
    </div>
  );
}

function Linha({
  rotulo,
  valor,
  tom,
  forte,
}: {
  rotulo: string;
  valor: string;
  tom?: "rose" | "emerald";
  forte?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={forte ? "text-slate-600 dark:text-zinc-300" : "text-slate-500 dark:text-zinc-400"}>
        {rotulo}
      </span>
      <span
        className={`tabular-nums ${
          tom === "rose"
            ? "text-rose-600 dark:text-rose-400"
            : tom === "emerald"
              ? "font-semibold text-emerald-700 dark:text-emerald-300"
              : forte
              ? "font-semibold text-slate-900 dark:text-zinc-100"
              : "text-slate-700 dark:text-zinc-200"
        }`}
      >
        {valor}
      </span>
    </div>
  );
}
