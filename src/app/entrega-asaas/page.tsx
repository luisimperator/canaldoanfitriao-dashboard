import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getAccess } from "@/lib/supabase-server";
import { Card, KpiCard, PageHeader } from "@/components/ui";
import { TmbBotao } from "@/components/TmbEntrega";

export const dynamic = "force-dynamic";

// Entrega Asaas → Eduzz/Nutror. Quem entrega é o robô do Foley (fora do
// painel); esta tela mostra o que ele fez/faria em cada compra do Asaas.

type Entrega = {
  compra_id: string;
  email: string | null;
  nome: string | null;
  descricao: string | null;
  valor_total: number | null;
  valor_parcela: number | null;
  parcelas: number | null;
  parcelas_pagas: number | null;
  primeira_paga_em: string | null;
  produto: string | null;
  eduzz_produto_id: string | null;
  status: string;
  detalhe: string | null;
  cobranca_status: string | null;
  marcado_por: string | null;
  atualizado_em: string;
};

type Config = {
  modo_teste: boolean;
  varredura_pedida_em: string | null;
  ultima_varredura: string | null;
  ultima_varredura_resumo: string | null;
};

const SELO: Record<string, { label: string; cls: string }> = {
  entregue: { label: "Entregue", cls: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30" },
  ja_tinha: { label: "Já tinha", cls: "bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30" },
  pendente: { label: "Entregue na Eduzz, conferindo", cls: "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30" },
  simulado: { label: "Entregar na Eduzz (teste)", cls: "bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-zinc-100 border-violet-200 dark:border-zinc-300/30" },
  sem_conta: { label: "Sem conta na Eduzz", cls: "bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30" },
  conferir: { label: "Conferir", cls: "bg-yellow-50 dark:bg-yellow-500/10 text-yellow-800 dark:text-yellow-200 border-yellow-200 dark:border-yellow-500/30" },
  aguardando: { label: "Aguardando 1ª parcela", cls: "bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-white/10" },
  estornado: { label: "Estorno: não libera", cls: "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30" },
  fora: { label: "Não é curso", cls: "bg-slate-100 dark:bg-white/[0.07] text-slate-500 dark:text-zinc-500 border-slate-200 dark:border-white/10" },
  erro: { label: "Erro", cls: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30" },
};

const ORDEM = ["simulado", "pendente", "sem_conta", "erro", "conferir", "aguardando", "entregue", "ja_tinha", "estornado", "fora"];

function quando(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function data(d: string | null): string {
  if (!d) return "";
  const [a, m, dia] = d.slice(0, 10).split("-");
  return `${dia}/${m}/${a.slice(2)}`;
}

function brl(v: number | null): string {
  return v === null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function Tabela({ linhas }: { linhas: Entrega[] }) {
  if (!linhas.length) {
    return <p className="text-sm text-slate-600 dark:text-zinc-400">Nenhuma compra ainda. Rode a varredura.</p>;
  }
  return (
    <div className="overflow-x-auto -mx-5 px-5">
      <table className="w-full text-sm min-w-[880px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500">
            <th className="py-2 pr-3">Comprador</th>
            <th className="py-2 pr-3">Valor</th>
            <th className="py-2 pr-3">Produto</th>
            <th className="py-2 pr-3">Parcela</th>
            <th className="py-2 pr-3">Entrega</th>
            <th className="py-2 pr-3">Atualizado</th>
            <th className="py-2">Ações</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const selo = SELO[l.status] ?? SELO.erro;
            const marcavel = ["simulado", "pendente", "sem_conta", "erro", "conferir"].includes(l.status);
            return (
              <tr key={l.compra_id} className="border-t border-slate-100 dark:border-white/[0.06] align-top">
                <td className="py-2 pr-3">
                  <div className="font-medium text-slate-900 dark:text-zinc-100">{l.nome ?? "—"}</div>
                  <div className="text-xs text-slate-500 dark:text-zinc-400">{l.email ?? "sem e-mail"}</div>
                  <div className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">{l.compra_id}</div>
                </td>
                <td className="py-2 pr-3 text-xs text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                  {brl(l.valor_total)}
                  {(l.parcelas ?? 1) > 1 && <div className="text-[11px] text-slate-400 dark:text-zinc-500">{l.parcelas}x {brl(l.valor_parcela)}</div>}
                </td>
                <td className="py-2 pr-3 text-xs text-slate-700 dark:text-zinc-300 max-w-[220px]">
                  {l.produto ?? <i className="text-slate-400">não identificado</i>}
                  {l.eduzz_produto_id && <div className="text-[11px] text-slate-400 dark:text-zinc-500">Eduzz {l.eduzz_produto_id}</div>}
                  {l.descricao && <div className="text-[11px] text-slate-400 dark:text-zinc-500 truncate" title={l.descricao}>{l.descricao}</div>}
                </td>
                <td className="py-2 pr-3 text-xs text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                  {(l.parcelas ?? 1) > 1 ? `${l.parcelas_pagas ?? 0}/${l.parcelas} pagas` : (l.parcelas_pagas ? "à vista, paga" : "à vista")}
                  {l.primeira_paga_em && <div className="text-[11px] text-slate-400 dark:text-zinc-500">1ª em {data(l.primeira_paga_em)}</div>}
                </td>
                <td className="py-2 pr-3 max-w-[360px]">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold border ${selo.cls}`}>{selo.label}</span>
                  <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{l.detalhe}</div>
                </td>
                <td className="py-2 pr-3 text-xs text-slate-400 dark:text-zinc-500 whitespace-nowrap">{quando(l.atualizado_em)}</td>
                <td className="py-2">
                  {marcavel ? (
                    <TmbBotao
                      leve
                      path="/api/asaas/entrega"
                      body={{ acao: "marcar", compra_id: l.compra_id }}
                      label="Já liberei à mão"
                      confirmar={`Confirma que o acesso de ${l.email ?? l.nome} já foi liberado na Eduzz/Nutror?`}
                    />
                  ) : (
                    <span className="text-xs text-slate-400 dark:text-zinc-500">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function EntregaAsaasPage() {
  const access = await getAccess();
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return (
      <div>
        <PageHeader title="Entrega Asaas → Eduzz/Nutror" />
        <Card>Supabase não configurado.</Card>
      </div>
    );
  }
  const [cfgR, entregasR] = await Promise.all([
    supabase.from("asaas_entrega_config").select("modo_teste, varredura_pedida_em, ultima_varredura, ultima_varredura_resumo").eq("id", 1).maybeSingle(),
    supabase
      .from("asaas_entregas")
      .select("compra_id, email, nome, descricao, valor_total, valor_parcela, parcelas, parcelas_pagas, primeira_paga_em, produto, eduzz_produto_id, status, detalhe, cobranca_status, marcado_por, atualizado_em")
      .order("atualizado_em", { ascending: false })
      .limit(1000),
  ]);
  const cfg = (cfgR.data ?? null) as Config | null;
  const todas = ((entregasR.data ?? []) as Entrega[]).sort(
    (a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status) || (b.primeira_paga_em ?? "").localeCompare(a.primeira_paga_em ?? ""),
  );
  const cursos = todas.filter((l) => l.status !== "fora");
  const fora = todas.filter((l) => l.status === "fora");
  const conta = (...s: string[]) => cursos.filter((l) => s.includes(l.status)).length;
  const pagas = cursos.filter((l) => (l.parcelas_pagas ?? 0) > 0).length;

  return (
    <div>
      <PageHeader
        title="Entrega Asaas → Eduzz/Nutror"
        subtitle="Quem paga a 1ª parcela do boleto no Asaas do CdA recebe na Nutror o curso que comprou, pela Entrega Manual da Eduzz"
      />

      {cfg?.modo_teste && (
        <div className="mb-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          <b>Modo teste ligado.</b> As compras pagas sem o curso ficam como &quot;Entregar na Eduzz (teste)&quot; e mostram o que seria feito. Nenhuma entrega sai.
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-7 gap-3 mb-4">
        <KpiCard label="Cobranças" value={String(cursos.length)} hint={`${pagas} com parcela paga`} />
        <KpiCard label="Entregues" value={String(conta("entregue"))} tone="good" />
        <KpiCard label="Já tinham" value={String(conta("ja_tinha"))} />
        <KpiCard label="Entregar na Eduzz" value={String(conta("simulado", "pendente"))} tone={conta("pendente") ? "warn" : "neutral"} />
        <KpiCard label="Sem conta na Eduzz" value={String(conta("sem_conta"))} tone={conta("sem_conta") ? "warn" : "neutral"} />
        <KpiCard label="Erros" value={String(conta("erro"))} tone={conta("erro") ? "bad" : "neutral"} />
        <KpiCard label="Conferir" value={String(conta("conferir"))} tone={conta("conferir") ? "warn" : "neutral"} />
      </div>

      <Card title="Compras no Asaas" className="mb-4">
        <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
          <TmbBotao path="/api/asaas/entrega" body={{ acao: "varredura" }} label="Rodar varredura" />
          <span>
            Última varredura: {quando(cfg?.ultima_varredura ?? null)}
            {cfg?.ultima_varredura_resumo ? ` — ${cfg.ultima_varredura_resumo}` : ""}
          </span>
          {cfg?.varredura_pedida_em && <span className="text-violet-600 dark:text-violet-400">Varredura pedida às {quando(cfg.varredura_pedida_em)}, na fila do robô</span>}
        </div>
        <Tabela linhas={cursos} />
      </Card>

      <div className="grid md:grid-cols-2 gap-4 mb-4">
        <Card title="Como funciona">
          <ol className="list-decimal pl-4 space-y-1.5 text-sm text-slate-600 dark:text-zinc-400">
            <li>O robô lê as cobranças do Asaas do CdA (a mesma sincronização do Financeiro) e junta as parcelas de cada compra.</li>
            <li>O produto sai da descrição da cobrança (A5E, Black, Gigantes). O que não dá pra saber com certeza fica em &quot;Conferir&quot;, nunca no chute.</li>
            <li>Parcelado libera depois da <b>1ª parcela paga</b>. Reembolso ou chargeback nunca libera.</li>
            <li>Antes de entregar, confere a Nutror: se o curso já está ativo, fica &quot;Já tinha&quot;.</li>
            <li>Se falta, faz a <b>Entrega Manual</b> do produto na Eduzz e confere na Nutror. Se a Eduzz recusa porque o e-mail não tem conta, fica &quot;Sem conta na Eduzz&quot;: o suporte pede pro aluno criar a conta em accounts.eduzz.com com esse e-mail e o robô tenta de novo.</li>
            <li>Roda de 30 em 30 minutos, das 7h às 23h. &quot;Rodar varredura&quot; põe uma rodada na fila.</li>
          </ol>
        </Card>
        <Card title="Produtos">
          <ul className="space-y-1.5 text-sm text-slate-600 dark:text-zinc-400">
            <li><b>Anfitrião 5 Estrelas</b> → Eduzz 1783828 (curso A5E na Nutror)</li>
            <li><b>Black Friday Histórica 2026</b> (inclusive a de aluno) → Eduzz 2914907 (pacote da Black na Nutror)</li>
            <li><b>Gigantes da Temporada</b> → Eduzz 2297739. O de 24 meses fica em Conferir: o acesso tem que ser estendido à mão.</li>
            <li><b>Mentoria Alfaiate</b>: sem curso na Nutror, fica em Conferir.</li>
            <li>Patrocínio e publi: não é curso, fica fora da tabela.</li>
          </ul>
          {access.isAdmin && cfg && (
            <div className="mt-4 text-xs">
              <TmbBotao
                leve
                path="/api/asaas/entrega"
                body={{ acao: "modo", modo_teste: !cfg.modo_teste }}
                label={cfg.modo_teste ? "Desligar modo teste" : "Ligar modo teste"}
                confirmar={cfg.modo_teste ? "Desligar o modo teste? O robô passa a liberar acesso de verdade." : "Ligar o modo teste? O robô para de liberar."}
              />
            </div>
          )}
        </Card>
      </div>

      {fora.length > 0 && (
        <Card title={`Fora da entrega (não é curso): ${fora.length}`} className="mb-4">
          <ul className="space-y-1 text-xs text-slate-500 dark:text-zinc-400">
            {fora.map((l) => (
              <li key={l.compra_id}>
                {l.nome} · {brl(l.valor_total)} · {l.descricao}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
