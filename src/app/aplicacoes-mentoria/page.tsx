import Link from "next/link";
import { Card, KpiCard, PageHeader } from "@/components/ui";
import { getAccess, getServerSupabase } from "@/lib/supabase-server";
import { PERGUNTAS } from "@/lib/aplicacao";

export const dynamic = "force-dynamic";
export const metadata = { title: "Aplicações da mentoria", robots: { index: false, follow: false } };

// Aplicações do formulário público link.canaldoanfitriao.com.br/aplicacao
// (Mentoria Alfaiate; Fernando, 07/12). Só gestor (app_access.is_admin): o
// porteiro (src/proxy.ts) barra a rota, a página confere de novo e o banco só
// devolve linha pra gestor (RLS em public.aplicacoes). Leitura com a sessão de
// quem está logado, nunca com a service role.

type Aplic = {
  id: string;
  status: "incompleta" | "enviada";
  lead: string | null;
  nome: string | null;
  whatsapp: string | null;
  cidade_imoveis: string | null;
  faturamento_faixa: string | null;
  pagamento: string | null;
  inicio: string | null;
  ultima_pergunta: number | null;
  utm_source: string | null;
  utm_campaign: string | null;
  origem: string | null;
  landing_url: string | null;
  teste: boolean;
  created_at: string;
  enviado_em: string | null;
  avisado_em: string | null;
  respostas: Record<string, string>;
} & Record<string, unknown>;

const STATUS: Record<Aplic["status"], { label: string; cls: string }> = {
  enviada: { label: "Enviada", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  incompleta: { label: "Incompleta", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
};

function quando(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function waLink(tel: string | null): string | null {
  let d = (tel ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  if (!d.startsWith("55") || d.length <= 11) d = "55" + d;
  return `https://wa.me/${d}`;
}

function Selo({ s, teste }: { s: Aplic["status"]; teste?: boolean }) {
  return (
    <span className="inline-flex gap-1">
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[s].cls}`}>{STATUS[s].label}</span>
      {teste && (
        <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          TESTE
        </span>
      )}
    </span>
  );
}

function Restrito() {
  return (
    <div>
      <PageHeader title="Aplicações da mentoria" />
      <Card>
        <p className="text-sm text-ink-2">Esta área é restrita aos gestores.</p>
      </Card>
    </div>
  );
}

export default async function AplicacoesMentoriaPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const access = await getAccess();
  if (!access.isAdmin) return <Restrito />;
  const sb = await getServerSupabase();
  if (!sb) return <Restrito />;
  const sp = await searchParams;

  if (sp.id) {
    const { data: a } = await sb.from("aplicacoes").select("*").eq("id", sp.id).maybeSingle<Aplic>();
    if (!a) {
      return (
        <div>
          <PageHeader title="Aplicação não encontrada" />
          <Link href="/aplicacoes-mentoria" className="text-sm underline">
            Voltar pra lista
          </Link>
        </div>
      );
    }
    const wa = waLink(a.whatsapp);
    return (
      <div className="space-y-5">
        <Link href="/aplicacoes-mentoria" className="text-sm text-ink-2 hover:underline">
          ← Todas as aplicações
        </Link>
        <PageHeader
          eyebrow="Aplicação · Mentoria Alfaiate"
          title={a.nome ?? "(sem nome)"}
          subtitle={`Começou ${quando(a.created_at)}${a.enviado_em ? ` · enviou ${quando(a.enviado_em)}` : ` · parou na pergunta ${(a.ultima_pergunta ?? 0) + 1} de ${PERGUNTAS.length}`}${a.lead ? ` · origem: ${a.lead}` : ""}`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Selo s={a.status} teste={a.teste} />
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="rounded-full bg-emerald-600 px-3 py-1 text-sm font-medium text-white">
              Chamar no WhatsApp
            </a>
          )}
          <span className="text-sm text-ink-2">Aviso no grupo: {a.avisado_em ? quando(a.avisado_em) : "—"}</span>
        </div>
        <Card title="Respostas">
          <dl className="space-y-3">
            {PERGUNTAS.map((p) => {
              const v = (a[p.id] as string | null) ?? a.respostas?.[p.id] ?? null;
              return (
                <div key={p.id}>
                  <dt className="text-xs text-ink-2">{p.titulo}</dt>
                  <dd className="whitespace-pre-wrap text-sm text-ink">{v ?? <span className="text-ink-2">—</span>}</dd>
                </div>
              );
            })}
          </dl>
        </Card>
        <Card title="Origem">
          <dl className="space-y-1.5 text-sm">
            {([
              ["lead", a.lead],
              ["utm_source", a.utm_source],
              ["utm_campaign", a.utm_campaign],
              ["Veio de", a.origem],
              ["URL de entrada", a.landing_url],
            ] as [string, string | null][]).map(([k, v]) => (
              <div key={k} className="flex gap-3">
                <dt className="w-28 shrink-0 text-ink-2">{k}</dt>
                <dd className="min-w-0 break-all text-ink">{v ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    );
  }

  const { data } = await sb
    .from("aplicacoes")
    .select("id, status, lead, nome, whatsapp, cidade_imoveis, faturamento_faixa, pagamento, inicio, teste, created_at, enviado_em, ultima_pergunta")
    .order("created_at", { ascending: false })
    .limit(500);
  const todas = (data as Aplic[] | null) ?? [];
  const n = (s: Aplic["status"]) => todas.filter((a) => a.status === s).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Aplicações da mentoria"
        subtitle="Quem preencheu link.canaldoanfitriao.com.br/aplicacao (Mentoria Alfaiate). Cada aplicação enviada também cai no grupo High Ticket. Só gestores veem."
      />
      <div className="grid grid-cols-3 gap-3">
        <KpiCard label="Total" value={String(todas.length)} />
        <KpiCard label="Enviadas" value={String(n("enviada"))} />
        <KpiCard label="Incompletas" value={String(n("incompleta"))} />
      </div>
      <Card>
        {todas.length === 0 ? (
          <p className="text-sm text-ink-2">Nenhuma aplicação ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pr-3 font-medium">Quando</th>
                  <th className="py-2 pr-3 font-medium">Nome</th>
                  <th className="py-2 pr-3 font-medium">Situação</th>
                  <th className="py-2 pr-3 font-medium">Cidade e imóveis</th>
                  <th className="py-2 pr-3 font-medium">Faturamento</th>
                  <th className="py-2 pr-3 font-medium">Pagamento</th>
                  <th className="py-2 pr-3 font-medium">Começar</th>
                  <th className="py-2 font-medium">Origem</th>
                </tr>
              </thead>
              <tbody>
                {todas.map((a) => (
                  <tr key={a.id} className="border-t border-line">
                    <td className="whitespace-nowrap py-2 pr-3 text-ink-2">{quando(a.created_at)}</td>
                    <td className="py-2 pr-3">
                      <Link href={`/aplicacoes-mentoria?id=${a.id}`} className="font-medium text-ink hover:underline">
                        {a.nome ?? "(sem nome)"}
                      </Link>
                      <span className="block text-xs text-ink-2">{a.whatsapp}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <Selo s={a.status} teste={a.teste} />
                    </td>
                    <td className="py-2 pr-3">{a.cidade_imoveis ?? "—"}</td>
                    <td className="py-2 pr-3">{a.faturamento_faixa ?? "—"}</td>
                    <td className="py-2 pr-3">{a.pagamento ?? "—"}</td>
                    <td className="py-2 pr-3">{a.inicio ?? "—"}</td>
                    <td className="py-2 text-ink-2">{a.lead ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
