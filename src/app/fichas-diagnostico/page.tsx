import Link from "next/link";
import { Card, KpiCard, PageHeader } from "@/components/ui";
import { getAccess, getServerSupabase } from "@/lib/supabase-server";
import { PERGUNTAS } from "@/lib/diagnostico";
import { brl } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fichas de diagnóstico", robots: { index: false, follow: false } };

// Fichas do formulário público link.canaldoanfitriao.com.br/diagnostico
// (leads pra call; Gusta, 03/12). Só gestor (app_access.is_admin): o porteiro
// (src/proxy.ts) barra a rota, a página confere de novo e o banco só devolve
// linha pra gestor (RLS em public.diagnostico_fichas). Leitura com a sessão
// de quem está logado, nunca com a service role.

type Ficha = {
  id: string;
  status: "incompleto" | "perfil" | "sem_perfil";
  nome: string | null;
  whatsapp: string | null;
  email: string | null;
  cidade: string | null;
  imoveis_faixa: string | null;
  faturamento_faixa: string | null;
  investir: string | null;
  ultima_pergunta: number | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  fbclid: string | null;
  fbp: string | null;
  fbc: string | null;
  origem: string | null;
  landing_url: string | null;
  mailchimp_ok: boolean | null;
  mailchimp_erro: string | null;
  teste: boolean;
  created_at: string;
  enviado_em: string | null;
  respostas: Record<string, string>;
} & Record<string, unknown>;

type Compra = { sale_date: string; product: string; status: string; amount: number | null; fonte: string | null; casou_por: string };

const STATUS: Record<Ficha["status"], { label: string; cls: string }> = {
  perfil: { label: "Perfil", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  sem_perfil: { label: "Sem perfil", cls: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300" },
  incompleto: { label: "Incompleto", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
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

function Selo({ s, teste }: { s: Ficha["status"]; teste?: boolean }) {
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
      <PageHeader title="Fichas de diagnóstico" />
      <Card>
        <p className="text-sm text-ink-2">Esta área é restrita aos gestores.</p>
      </Card>
    </div>
  );
}

export default async function FichasDiagnosticoPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; status?: string }>;
}) {
  const access = await getAccess();
  if (!access.isAdmin) return <Restrito />;
  const sb = await getServerSupabase();
  if (!sb) return <Restrito />;
  const sp = await searchParams;

  if (sp.id) {
    const { data: f } = await sb.from("diagnostico_fichas").select("*").eq("id", sp.id).maybeSingle<Ficha>();
    if (!f) {
      return (
        <div>
          <PageHeader title="Ficha não encontrada" />
          <Link href="/fichas-diagnostico" className="text-sm underline">
            Voltar pra lista
          </Link>
        </div>
      );
    }
    const { data: compras } = await sb.rpc("diagnostico_compras", { p_ficha: f.id });
    const lista = (compras as Compra[] | null) ?? [];
    const wa = waLink(f.whatsapp);
    const utm: [string, string | null][] = [
      ["utm_source", f.utm_source],
      ["utm_medium", f.utm_medium],
      ["utm_campaign", f.utm_campaign],
      ["utm_content", f.utm_content],
      ["utm_term", f.utm_term],
      ["fbclid", f.fbclid],
      ["_fbp", f.fbp],
      ["_fbc", f.fbc],
      ["Veio de", f.origem],
      ["URL de entrada", f.landing_url],
    ];
    return (
      <div className="space-y-5">
        <Link href="/fichas-diagnostico" className="text-sm text-ink-2 hover:underline">
          ← Todas as fichas
        </Link>
        <PageHeader
          eyebrow="Ficha de diagnóstico"
          title={f.nome ?? "(sem nome)"}
          subtitle={`Começou ${quando(f.created_at)}${f.enviado_em ? ` · enviou ${quando(f.enviado_em)}` : ` · parou na pergunta ${(f.ultima_pergunta ?? 0) + 1} de ${PERGUNTAS.length}`}`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Selo s={f.status} teste={f.teste} />
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="rounded-full bg-emerald-600 px-3 py-1 text-sm font-medium text-white">
              Chamar no WhatsApp
            </a>
          )}
          <span className="text-sm text-ink-2">
            Mailchimp: {f.mailchimp_ok === null ? "—" : f.mailchimp_ok ? "ok" : `falhou (${f.mailchimp_erro ?? "?"})`}
          </span>
        </div>
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Card title="Respostas">
            <dl className="space-y-3">
              {PERGUNTAS.map((p) => {
                const v = (f[p.id] as string | null) ?? f.respostas?.[p.id] ?? null;
                return (
                  <div key={p.id}>
                    <dt className="text-xs text-ink-2">{p.titulo}</dt>
                    <dd className="whitespace-pre-wrap text-sm text-ink">{v ?? <span className="text-ink-2">—</span>}</dd>
                  </div>
                );
              })}
            </dl>
          </Card>
          <div className="space-y-5">
            <Card title="Compras no Canal do Anfitrião">
              {lista.length === 0 ? (
                <p className="text-sm text-ink-2">Nenhuma compra achada pelo e-mail ou pelo telefone.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {lista.map((c, i) => (
                    <li key={i} className="flex justify-between gap-3 border-b border-line pb-2 last:border-0">
                      <span>
                        <span className="text-ink">{c.product}</span>
                        <span className="block text-xs text-ink-2">
                          {c.sale_date.split("-").reverse().join("/")} · {c.status} · achado por {c.casou_por}
                        </span>
                      </span>
                      <span className="whitespace-nowrap text-ink">{c.amount != null ? brl(Number(c.amount)) : "—"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Origem (UTM)">
              <dl className="space-y-1.5 text-sm">
                {utm.map(([k, v]) => (
                  <div key={k} className="flex gap-3">
                    <dt className="w-28 shrink-0 text-ink-2">{k}</dt>
                    <dd className="min-w-0 break-all text-ink">{v ?? "—"}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  const { data } = await sb
    .from("diagnostico_fichas")
    .select("id, status, nome, whatsapp, cidade, imoveis_faixa, faturamento_faixa, investir, utm_source, utm_campaign, teste, created_at, enviado_em, ultima_pergunta")
    .order("created_at", { ascending: false })
    .limit(500);
  const todas = (data as Ficha[] | null) ?? [];
  const filtro = sp.status && sp.status in STATUS ? (sp.status as Ficha["status"]) : null;
  const fichas = filtro ? todas.filter((f) => f.status === filtro) : todas;
  const n = (s: Ficha["status"]) => todas.filter((f) => f.status === s).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fichas de diagnóstico"
        subtitle="Quem respondeu o formulário link.canaldoanfitriao.com.br/diagnostico. Perfil = 6+ imóveis ou R$ 15 mil+/mês e não disse 'não agora'. Só gestores veem."
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Total" value={String(todas.length)} />
        <KpiCard label="Perfil" value={String(n("perfil"))} />
        <KpiCard label="Sem perfil" value={String(n("sem_perfil"))} />
        <KpiCard label="Incompletas" value={String(n("incompleto"))} />
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[null, "perfil", "sem_perfil", "incompleto"].map((s) => (
          <Link
            key={s ?? "todas"}
            href={s ? `/fichas-diagnostico?status=${s}` : "/fichas-diagnostico"}
            className={`rounded-full border px-3 py-1 ${filtro === s ? "border-ink bg-ink text-surface" : "border-line text-ink-2"}`}
          >
            {s ? STATUS[s as Ficha["status"]].label : "Todas"}
          </Link>
        ))}
      </div>
      <Card>
        {fichas.length === 0 ? (
          <p className="text-sm text-ink-2">Nenhuma ficha ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pr-3 font-medium">Quando</th>
                  <th className="py-2 pr-3 font-medium">Nome</th>
                  <th className="py-2 pr-3 font-medium">Situação</th>
                  <th className="py-2 pr-3 font-medium">Imóveis</th>
                  <th className="py-2 pr-3 font-medium">Faturamento</th>
                  <th className="py-2 pr-3 font-medium">Investir</th>
                  <th className="py-2 pr-3 font-medium">Cidade</th>
                  <th className="py-2 font-medium">Origem</th>
                </tr>
              </thead>
              <tbody>
                {fichas.map((f) => (
                  <tr key={f.id} className="border-t border-line">
                    <td className="whitespace-nowrap py-2 pr-3 text-ink-2">{quando(f.created_at)}</td>
                    <td className="py-2 pr-3">
                      <Link href={`/fichas-diagnostico?id=${f.id}`} className="font-medium text-ink hover:underline">
                        {f.nome ?? "(sem nome)"}
                      </Link>
                      <span className="block text-xs text-ink-2">{f.whatsapp}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <Selo s={f.status} teste={f.teste} />
                    </td>
                    <td className="py-2 pr-3">{f.imoveis_faixa ?? "—"}</td>
                    <td className="py-2 pr-3">{f.faturamento_faixa ?? "—"}</td>
                    <td className="py-2 pr-3">{f.investir ?? "—"}</td>
                    <td className="py-2 pr-3">{f.cidade ?? "—"}</td>
                    <td className="py-2 text-ink-2">{[f.utm_source, f.utm_campaign].filter(Boolean).join(" / ") || "—"}</td>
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
