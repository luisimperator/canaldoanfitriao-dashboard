import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { getAccess, getServerSupabase } from "@/lib/supabase-server";
import { FILTROS_PRODUTO, ORDENS, dataBr, detalheDados, quando, type AlunoLinha, type ImoveisResumo } from "@/lib/alunos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Alunos", robots: { index: false, follow: false } };

// Alunos (Gusta, 18/12: "coletar os dados dos clientes pra ir tendo cases ao
// longo do tempo"). Todo mundo que conversou com o Max, com o que ele coletou
// e as compras. Só gestor (app_access.is_admin): o porteiro (src/proxy.ts)
// barra a rota, a página confere de novo e a função alunos_lista só devolve
// linha pra gestor. Leitura com a sessão de quem está logado, nunca com a
// service role.

const POR_PAGINA = 100;

function Restrito() {
  return (
    <div>
      <PageHeader title="Alunos" />
      <Card>
        <p className="text-sm text-ink-2">Esta área é restrita aos gestores.</p>
      </Card>
    </div>
  );
}

function urlCom(base: { q?: string; produto?: string; ordem?: string; pagina?: number }) {
  const p = new URLSearchParams();
  if (base.q) p.set("q", base.q);
  if (base.produto) p.set("produto", base.produto);
  if (base.ordem) p.set("ordem", base.ordem);
  if (base.pagina && base.pagina > 1) p.set("pagina", String(base.pagina));
  const s = p.toString();
  return s ? `/alunos?${s}` : "/alunos";
}

export default async function AlunosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; produto?: string; ordem?: string; pagina?: string }>;
}) {
  const access = await getAccess();
  if (!access.isAdmin) return <Restrito />;
  const sb = await getServerSupabase();
  if (!sb) return <Restrito />;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const produto = FILTROS_PRODUTO.some((f) => f.id === sp.produto) ? sp.produto! : "";
  const ordem = ORDENS.some((o) => o.id && o.id === sp.ordem) ? sp.ordem! : "";
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);

  // alunos_lista_dados (0192) = alunos_lista + placar de dados e ordenação.
  const { data, error } = await sb.rpc("alunos_lista_dados", {
    p_busca: q || null,
    p_produto: produto || null,
    p_limite: POR_PAGINA,
    p_offset: (pagina - 1) * POR_PAGINA,
    p_ordem: ordem || null,
  });
  const linhas = (data as AlunoLinha[] | null) ?? [];
  const { data: imvData } = await sb.rpc("alunos_imoveis_resumo");
  const imv = new Map(((imvData as ImoveisResumo[] | null) ?? []).map((r) => [r.contact_id, r]));
  const total = linhas[0]?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Alunos"
        subtitle="Todo mundo que conversou com o Max: o que ele coletou (cidade, imóveis, papel, números do mês) e o que comprou. Clique no nome pra ver a ficha e a evolução. Só gestores veem."
      />
      <form action="/alunos" className="flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Buscar por nome, telefone ou e-mail"
          className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink placeholder:text-ink-2 sm:max-w-sm"
        />
        {produto && <input type="hidden" name="produto" value={produto} />}
        {ordem && <input type="hidden" name="ordem" value={ordem} />}
        <button className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface">Buscar</button>
      </form>
      <div className="flex flex-wrap gap-2 text-sm">
        {[{ id: "", label: "Todos" }, ...FILTROS_PRODUTO].map((f) => (
          <Link
            key={f.id || "todos"}
            href={urlCom({ q, produto: f.id, ordem })}
            className={`rounded-full border px-3 py-1 ${produto === f.id ? "border-ink bg-ink text-surface" : "border-line text-ink-2"}`}
          >
            {f.label}
          </Link>
        ))}
        <span className="self-center text-xs text-ink-2">
          {total.toLocaleString("pt-BR")} {total === 1 ? "pessoa" : "pessoas"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-ink-2">Ordenar por:</span>
        {ORDENS.map((o) => (
          <Link
            key={o.id || "ultimo"}
            href={urlCom({ q, produto, ordem: o.id })}
            className={`rounded-full border px-3 py-1 ${ordem === o.id ? "border-ink bg-ink text-surface" : "border-line text-ink-2"}`}
          >
            {o.label}
          </Link>
        ))}
      </div>
      <Card>
        {error ? (
          <p className="text-sm text-rose-600">Não consegui carregar a lista ({error.message}).</p>
        ) : linhas.length === 0 ? (
          <p className="text-sm text-ink-2">Ninguém encontrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pr-3 font-medium">Nome</th>
                  <th
                    className="py-2 pr-3 font-medium"
                    title="Quanto o Max já sabe da pessoa: dados preenchidos + meses com números (faturamento/ocupação/diária) + links de anúncio/perfil que ela mandou + aulas que o Max indicou"
                  >
                    Dados
                  </th>
                  <th className="py-2 pr-3 font-medium">Cidade</th>
                  <th className="py-2 pr-3 font-medium">Imóveis</th>
                  <th className="py-2 pr-3 font-medium" title="Anúncios ativos na página pública do anfitrião no Airbnb (medição mensal)">
                    Imóveis no perfil
                  </th>
                  <th className="py-2 pr-3 font-medium">Papel</th>
                  <th className="py-2 pr-3 font-medium">Comprou</th>
                  <th className="py-2 pr-3 font-medium">Último contato</th>
                  <th className="py-2 font-medium">Números</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((a) => (
                  <tr key={a.contact_id} className="border-t border-line align-top">
                    <td className="py-2 pr-3">
                      <Link href={`/alunos/${a.contact_id}`} className="font-medium text-ink hover:underline">
                        {a.nome ?? "(sem nome)"}
                      </Link>
                      <span className="block text-xs text-ink-2">{a.telefone}</span>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums" title={detalheDados(a)}>
                      {a.dados > 0 ? (
                        <span className="cursor-help">
                          <span className="font-semibold text-ink">{a.dados}</span>
                          <span className="block text-[11px] text-ink-2">
                            {[
                              a.fatos > 0 && `${a.fatos} ${a.fatos === 1 ? "dado" : "dados"}`,
                              a.meses_com_numeros > 0 && `${a.meses_com_numeros} ${a.meses_com_numeros === 1 ? "mês" : "meses"}`,
                              a.links > 0 && `${a.links} ${a.links === 1 ? "link" : "links"}`,
                              a.aulas > 0 && `${a.aulas} ${a.aulas === 1 ? "aula" : "aulas"}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      ) : (
                        <span className="text-ink-2">—</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{a.cidade ?? "—"}</td>
                    <td className="py-2 pr-3">{a.imoveis ?? "—"}</td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">
                      {(() => {
                        const r = imv.get(a.contact_id);
                        if (!r) return <span className="text-ink-2">—</span>;
                        const d = r.qtd_anterior != null ? r.qtd - r.qtd_anterior : 0;
                        return (
                          <>
                            {r.qtd}
                            {d !== 0 && (
                              <span className={`ml-1 text-[11px] ${d > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                {d > 0 ? `▲ +${d}` : `▼ ${d}`}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td className="py-2 pr-3">{a.papel ?? "—"}</td>
                    <td className="py-2 pr-3">
                      {a.produtos.length === 0 ? (
                        <span className="text-ink-2">—</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {a.produtos.map((p) => (
                            <span
                              key={p.p}
                              className="whitespace-nowrap rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-ink dark:bg-zinc-800"
                              title={`primeira compra ${dataBr(p.d)}`}
                            >
                              {p.p} · {dataBr(p.d)}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-ink-2">{quando(a.ultimo_contato)}</td>
                    <td className="whitespace-nowrap py-2">
                      {a.meses_com_numeros > 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                          {a.meses_com_numeros} {a.meses_com_numeros === 1 ? "mês" : "meses"}
                        </span>
                      ) : (
                        <span className="text-ink-2">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {paginas > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          {pagina > 1 && (
            <Link href={urlCom({ q, produto, ordem, pagina: pagina - 1 })} className="rounded-full border border-line px-3 py-1 text-ink-2">
              ← Anterior
            </Link>
          )}
          <span className="text-ink-2">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas && (
            <Link href={urlCom({ q, produto, ordem, pagina: pagina + 1 })} className="rounded-full border border-line px-3 py-1 text-ink-2">
              Próxima →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
