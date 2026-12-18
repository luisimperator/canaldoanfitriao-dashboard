import Link from "next/link";
import { Card, KpiCard, PageHeader } from "@/components/ui";
import { AlunoNumeros } from "@/components/AlunoNumeros";
import { AlunoImoveisPerfil } from "@/components/AlunoImoveisPerfil";
import { getAccess, getServerSupabase } from "@/lib/supabase-server";
import { brl } from "@/lib/format";
import {
  ORDEM_FATO,
  ROTULO_FATO,
  anunciosDoAluno,
  aulasIndicadas,
  dataBr,
  mudancaAnuncios,
  quando,
  valorFato,
  type FichaAluno,
  type ImoveisMes,
} from "@/lib/alunos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ficha do aluno", robots: { index: false, follow: false } };

// Ficha de um aluno (Gusta, 18/12): o que o Max coletou com a data, os números
// de cada mês, anúncios e aulas que apareceram na conversa, compras e o link
// pra conversa no WhatsApp do Max. Só gestor: porteiro + esta checagem + a
// função alunos_ficha (devolve nada pra quem não é gestor). Sessão de quem
// está logado, nunca service role.

function Restrito() {
  return (
    <div>
      <PageHeader title="Ficha do aluno" />
      <Card>
        <p className="text-sm text-ink-2">Esta área é restrita aos gestores.</p>
      </Card>
    </div>
  );
}

function mesBr(m: string): string {
  const [y, mm] = m.split("-").map(Number);
  const t = new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default async function FichaAlunoPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess();
  if (!access.isAdmin) return <Restrito />;
  const sb = await getServerSupabase();
  if (!sb) return <Restrito />;
  const { id } = await params;
  const ok = /^[0-9a-f-]{36}$/i.test(id);
  const { data } = ok ? await sb.rpc("alunos_ficha", { p_contact: id }) : { data: null };
  const f = data as FichaAluno | null;
  const { data: imvData } = ok && f ? await sb.rpc("alunos_imoveis_historico", { p_contact: id }) : { data: null };
  const imoveis = ((imvData as ImoveisMes[] | null) ?? []).filter((x) => x.plataforma === "airbnb");
  if (!f) {
    return (
      <div>
        <PageHeader title="Aluno não encontrado" />
        <Link href="/alunos" className="text-sm underline">
          Voltar pra lista
        </Link>
      </div>
    );
  }

  const fatos = [...f.fatos].sort((a, b) => {
    const ia = ORDEM_FATO.indexOf(a.key);
    const ib = ORDEM_FATO.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const metricas = [...f.metricas].sort((a, b) => (a.mes < b.mes ? -1 : 1));
  const ultimaMet = metricas.at(-1);
  const aulas = aulasIndicadas(f.aulas);
  const anuncios = anunciosDoAluno(f.anuncios);
  const pagas = f.compras.filter((c) => c.paga);
  const totalPago = pagas.reduce((s, c) => s + Number(c.valor ?? 0), 0);
  const imvOk = imoveis.filter((x) => x.erro == null && x.qtd != null);
  const imvUlt = imvOk.at(-1);
  const imvAnt = imvOk.at(-2);
  const imvMud = imvUlt ? mudancaAnuncios(imvAnt?.ids, imvUlt.ids) : null;
  const imvErro = imoveis.at(-1)?.erro ?? null;

  return (
    <div className="space-y-5">
      <Link href="/alunos" className="text-sm text-ink-2 hover:underline">
        ← Todos os alunos
      </Link>
      <PageHeader
        eyebrow="Ficha do aluno"
        title={f.contato.nome ?? "(sem nome)"}
        subtitle={`Fala com o Max desde ${quando(f.contato.desde, false)} · último contato ${quando(f.contato.ultimo_contato)} · ${f.contato.mensagens.toLocaleString("pt-BR")} mensagens${f.contato.usa_app ? " · usa o app do Max" : ""}`}
      />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-ink-2">{f.contato.telefone}</span>
        {f.contato.emails.length > 0 && <span className="text-ink-2">{f.contato.emails.join(", ")}</span>}
        <Link
          href={`/whatsapp-max?contato=${f.contato.id}`}
          className="rounded-full bg-emerald-600 px-3 py-1 text-sm font-medium text-white"
        >
          Ver conversa com o Max
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Meses com números" value={String(metricas.length)} />
        <KpiCard
          label="Último faturamento"
          value={ultimaMet?.faturamento != null ? brl(Number(ultimaMet.faturamento)) : "—"}
          hint={ultimaMet ? mesBr(ultimaMet.mes) : undefined}
        />
        <KpiCard label="Compras pagas" value={String(pagas.length)} hint={pagas.length ? brl(totalPago) : undefined} />
        <KpiCard label="Aulas indicadas" value={String(aulas.length)} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0 space-y-5">
          <Card title="Números de cada mês">
            {metricas.length === 0 ? (
              <p className="text-sm text-ink-2">O aluno ainda não passou números pro Max.</p>
            ) : (
              <>
                <AlunoNumeros
                  dados={metricas.map((m) => ({
                    mes: m.mes,
                    faturamento: m.faturamento != null ? Number(m.faturamento) : null,
                    ocupacao: m.ocupacao != null ? Number(m.ocupacao) : null,
                    diaria: m.diaria != null ? Number(m.diaria) : null,
                  }))}
                />
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-ink-2">
                      <tr>
                        <th className="py-1.5 pr-3 font-medium">Mês</th>
                        <th className="py-1.5 pr-3 font-medium">Faturamento</th>
                        <th className="py-1.5 pr-3 font-medium">Ocupação</th>
                        <th className="py-1.5 pr-3 font-medium">Diária</th>
                        <th className="py-1.5 font-medium">Informado em</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...metricas].reverse().slice(0, 24).map((m) => (
                        <tr key={m.mes} className="border-t border-line">
                          <td className="whitespace-nowrap py-1.5 pr-3">{mesBr(m.mes)}</td>
                          <td className="py-1.5 pr-3 tabular-nums">{m.faturamento != null ? brl(Number(m.faturamento)) : "—"}</td>
                          <td className="py-1.5 pr-3 tabular-nums">{m.ocupacao != null ? `${Number(m.ocupacao).toLocaleString("pt-BR")}%` : "—"}</td>
                          <td className="py-1.5 pr-3 tabular-nums">{m.diaria != null ? brl(Number(m.diaria)) : "—"}</td>
                          <td className="py-1.5 text-ink-2">{quando(m.atualizado, false)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {metricas.length > 24 && (
                    <p className="mt-2 text-xs text-ink-2">Mostrando os 24 meses mais recentes (o gráfico tem todos).</p>
                  )}
                </div>
              </>
            )}
          </Card>

          <Card title="Aulas que o Max indicou">
            {aulas.length === 0 ? (
              <p className="text-sm text-ink-2">Nenhum link de aula na conversa ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {aulas.map((a) => (
                  <li key={a.url} className="border-b border-line pb-2 last:border-0">
                    <a href={a.url} target="_blank" rel="noreferrer" className="text-ink hover:underline">
                      {a.titulo || "Aula"}
                    </a>
                    <span className="block text-xs text-ink-2">
                      {[a.curso, `indicada em ${quando(a.primeira, false)}`, a.vezes > 1 ? `${a.vezes} vezes` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-ink-2">Tirado dos links de aula que o Max mandou na conversa.</p>
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card title="Dados coletados pelo Max">
            {fatos.length === 0 ? (
              <p className="text-sm text-ink-2">O Max ainda não coletou dados desta pessoa.</p>
            ) : (
              <dl className="space-y-2.5 text-sm">
                {fatos.map((x) => (
                  <div key={x.key} className="flex justify-between gap-3 border-b border-line pb-2 last:border-0">
                    <dt className="text-ink-2">{ROTULO_FATO[x.key] ?? x.key}</dt>
                    <dd className="text-right">
                      <span className="text-ink">{x.skipped ? "não quis responder" : valorFato(x.key, x.value)}</span>
                      <span className="block text-[11px] text-ink-2">
                        {quando(x.atualizado ?? x.criado, false)}
                        {x.source === "user" ? " · pelo aluno no app" : ""}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {f.historico.some((h) => h.de != null) && (
              <div className="mt-4">
                <div className="mb-1 text-xs font-medium text-ink-2">O que mudou</div>
                <ul className="space-y-1 text-xs text-ink-2">
                  {f.historico
                    .filter((h) => h.de != null)
                    .map((h, i) => (
                      <li key={i}>
                        {quando(h.em, false)} · {ROTULO_FATO[h.key] ?? h.key}: {valorFato(h.key, h.de)} → {valorFato(h.key, h.para)}
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </Card>

          <Card title="Imóveis no perfil (mês a mês)">
            {imoveis.length === 0 ? (
              <p className="text-sm text-ink-2">Ainda não medido (precisa de um link de Airbnb do aluno na conversa).</p>
            ) : !imvUlt ? (
              <p className="text-sm text-ink-2">Não deu pra medir: {imvErro}.</p>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  <span className="text-2xl font-semibold tabular-nums text-ink">{imvUlt.qtd}</span>
                  <span className="text-ink-2">
                    {imvUlt.qtd === 1 ? "anúncio" : "anúncios"} em {mesBr(imvUlt.mes)}
                    {imvAnt && imvAnt.qtd != null && imvUlt.qtd! !== imvAnt.qtd && (
                      <span className={imvUlt.qtd! > imvAnt.qtd ? " text-emerald-600" : " text-rose-600"}>
                        {" "}
                        {imvUlt.qtd! > imvAnt.qtd ? "▲ +" : "▼ "}
                        {imvUlt.qtd! - imvAnt.qtd} desde {mesBr(imvAnt.mes).toLowerCase()}
                      </span>
                    )}
                  </span>
                </div>
                {imvOk.length > 1 && (
                  <AlunoImoveisPerfil dados={imvOk.map((x) => ({ mes: x.mes, qtd: x.qtd ?? 0 }))} />
                )}
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-2">Perfil</dt>
                    <dd className="text-right">
                      {imvUlt.perfil_url ? (
                        <a href={imvUlt.perfil_url} target="_blank" rel="noreferrer" className="text-ink hover:underline">
                          {imvUlt.perfil_nome ?? "Anfitrião"} no Airbnb
                        </a>
                      ) : (
                        "—"
                      )}
                      <span className="block text-[11px] text-ink-2">
                        {imvUlt.origem === "perfil" ? "link do perfil mandado pelo aluno" : "achado pelo anúncio que o aluno mandou"}
                      </span>
                    </dd>
                  </div>
                  {imvUlt.nota != null && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-2">Nota média dos anúncios</dt>
                      <dd className="tabular-nums">{Number(imvUlt.nota).toLocaleString("pt-BR")}</dd>
                    </div>
                  )}
                  {imvUlt.avaliacoes != null && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-2">Comentários no perfil</dt>
                      <dd className="tabular-nums">{imvUlt.avaliacoes.toLocaleString("pt-BR")}</dd>
                    </div>
                  )}
                  {imvUlt.superhost && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-2">Superhost</dt>
                      <dd>sim</dd>
                    </div>
                  )}
                </dl>
                {imvAnt && imvMud && (imvMud.entraram.length > 0 || imvMud.sairam.length > 0) && (
                  <div className="mt-3 text-xs text-ink-2">
                    {imvMud.entraram.length > 0 && (
                      <div>
                        Entraram:{" "}
                        {imvMud.entraram.map((x) => (
                          <a key={x} href={`https://www.airbnb.com.br/rooms/${x}`} target="_blank" rel="noreferrer" className="mr-2 underline">
                            {x}
                          </a>
                        ))}
                      </div>
                    )}
                    {imvMud.sairam.length > 0 && (
                      <div>
                        Saíram:{" "}
                        {imvMud.sairam.map((x) => (
                          <a key={x} href={`https://www.airbnb.com.br/rooms/${x}`} target="_blank" rel="noreferrer" className="mr-2 underline">
                            {x}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {imoveis.at(-1)?.links_booking?.length ? (
                  <p className="mt-2 text-xs text-ink-2">Também tem link de Booking (ainda sem contagem).</p>
                ) : null}
              </>
            )}
            <p className="mt-3 text-xs text-ink-2">
              Lido uma vez por mês na página pública do anfitrião no Airbnb (só leitura, sem login).
              {imvUlt ? ` Última medição ${quando(imvUlt.medido_em, false)}.` : ""}
            </p>
          </Card>

          <Card title="Imóveis e anúncios">
            {anuncios.length === 0 ? (
              <p className="text-sm text-ink-2">Nenhum link de anúncio na conversa.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {anuncios.map((a) => (
                  <li key={a.url} className="flex justify-between gap-3 border-b border-line pb-2 last:border-0">
                    <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 break-all text-ink hover:underline">
                      {a.url.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                    <span className="shrink-0 text-right text-xs text-ink-2">
                      {a.plataforma}
                      <span className="block">{quando(a.primeira, false)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Compras">
            {f.compras.length === 0 ? (
              <p className="text-sm text-ink-2">Nenhuma compra achada pelo telefone ou pelo e-mail.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {f.compras.map((c, i) => (
                  <li key={i} className="flex justify-between gap-3 border-b border-line pb-2 last:border-0">
                    <span className="min-w-0">
                      <span className="text-ink">{c.produto}</span>
                      <span className="block text-xs text-ink-2">
                        {dataBr(c.data)} · {c.fonte === "tmb" ? "TMB" : c.fonte === "asaas" ? "Asaas" : "Eduzz"} · {c.status}
                      </span>
                    </span>
                    <span className={`whitespace-nowrap ${c.paga ? "text-ink" : "text-ink-2 line-through"}`}>
                      {c.valor != null ? brl(Number(c.valor)) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
