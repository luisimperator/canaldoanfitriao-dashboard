import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { Card } from "@/components/ui";
import {
  avaliarConta,
  avaliarNumero,
  historicoPorNumero,
  nomeLimite,
  nomePodeEnviar,
  nomeQualidade,
  nomeStatusNome,
  nomeStatusNumero,
  normalizarSaude,
  pior,
  traduzirAviso,
  type Nivel,
} from "@/lib/saude-whatsapp";

// Card "Saúde dos números" (Fernando, 30/11). Semáforo geral no topo, um bloco
// por número com o que a Meta diz dele e os últimos 30 dias de qualidade.
// Só leitura: os dados vêm da migração 0164 (lidos da Meta de hora em hora).

const DIAS_HISTORICO = 30;

const COR: Record<Nivel, { bola: string; texto: string; faixa: string; nome: string }> = {
  verde: {
    bola: "bg-emerald-500",
    texto: "text-emerald-700 dark:text-emerald-400",
    faixa: "border-emerald-500/30 bg-emerald-500/10",
    nome: "Saudável",
  },
  amarelo: {
    bola: "bg-amber-500",
    texto: "text-amber-700 dark:text-amber-400",
    faixa: "border-amber-500/30 bg-amber-500/10",
    nome: "Atenção",
  },
  vermelho: {
    bola: "bg-rose-500",
    texto: "text-rose-700 dark:text-rose-400",
    faixa: "border-rose-500/30 bg-rose-500/10",
    nome: "Problema",
  },
};

function quando(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function diasAte(hoje: string, n: number): string[] {
  const out: string[] = [];
  const base = new Date(`${hoje}T12:00:00Z`);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function Bola({ nivel, className = "" }: { nivel: Nivel; className?: string }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${COR[nivel].bola} ${className}`} />;
}

export async function SaudeNumerosWhatsApp({ hoje }: { hoje: string }) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("painel_whatsapp_saude", { p_dias: DIAS_HISTORICO });
  if (error) {
    return (
      <Card title="Saúde dos números" className="mb-6">
        <p className="text-sm text-ink-2">Não deu pra ler a saúde dos números: {error.message}</p>
      </Card>
    );
  }
  const s = normalizarSaude(data);
  if (s.numeros.length === 0) {
    return (
      <Card title="Saúde dos números" className="mb-6">
        <p className="text-sm text-ink-2">Ainda sem leitura da Meta (ela roda de hora em hora).</p>
      </Card>
    );
  }

  const numeros = s.numeros.map((n) => ({ n, ...avaliarNumero(n) }));
  const contas = s.contas.map((c) => ({ c, ...avaliarConta(c) }));
  let geral: Nivel = "verde";
  for (const x of [...numeros, ...contas]) geral = pior(geral, x.nivel);
  const atrasada = s.atualizado_em ? Date.now() - new Date(s.atualizado_em).getTime() > 3 * 3600_000 : true;
  if (atrasada) geral = pior(geral, "amarelo");

  const problemas = numeros.filter((x) => x.nivel !== "verde").length + contas.filter((x) => x.nivel !== "verde").length;
  const dias = diasAte(hoje, DIAS_HISTORICO);
  const hist = historicoPorNumero(s.historico, dias);
  const totalModelos = s.contas.reduce((t, c) => t + c.modelos, 0);

  return (
    <Card title="Saúde dos números" className="mb-6 min-w-0">
      <div className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[16px] border px-4 py-3 ${COR[geral].faixa}`}>
        <Bola nivel={geral} className="h-3.5 w-3.5" />
        <span className={`text-base font-semibold ${COR[geral].texto}`}>{COR[geral].nome}</span>
        <span className="text-sm text-ink-2">
          {geral === "verde"
            ? `${numeros.length} números e ${totalModelos.toLocaleString("pt-BR")} modelos sem alerta da Meta.`
            : `${problemas} ${problemas === 1 ? "ponto pede" : "pontos pedem"} atenção.`}
          {atrasada && " Leitura da Meta atrasada (mais de 3 h)."}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {numeros.map(({ n, nivel, motivos }) => {
          const h = hist.get(n.phone_id) ?? [];
          return (
            <div key={n.phone_id} className="rounded-[16px] border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-ink">{n.numero ?? n.phone_id}</div>
                  <div className="truncate text-xs text-ink-2">
                    {n.nome ?? "—"} · conta {n.conta ?? n.waba_id}
                  </div>
                </div>
                <span className={`flex shrink-0 items-center gap-1.5 text-sm font-semibold ${COR[nivel].texto}`}>
                  <Bola nivel={nivel} />
                  {COR[nivel].nome}
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-ink-2">Qualidade</dt>
                <dd className="text-ink">{nomeQualidade(n.qualidade)}</dd>
                <dt className="text-ink-2">Limite de envio</dt>
                <dd className="text-ink">{nomeLimite(n.limite)}</dd>
                <dt className="text-ink-2">Número</dt>
                <dd className="text-ink">{nomeStatusNumero(n.status)}</dd>
                <dt className="text-ink-2">Nome de exibição</dt>
                <dd className="text-ink">{nomeStatusNome(n.nome_status)}</dd>
                <dt className="text-ink-2">Envio</dt>
                <dd className="text-ink">{nomePodeEnviar(n.pode_enviar)}</dd>
              </dl>

              {motivos.length > 0 && (
                <p className={`mt-3 text-xs ${COR[nivel].texto}`}>{motivos.join(" · ")}</p>
              )}
              {(n.avisos ?? []).length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
                  {(n.avisos ?? []).map((a) => (
                    <li key={a}>Meta: {traduzirAviso(a)}</li>
                  ))}
                </ul>
              )}

              <div className="mt-3">
                <div className="flex gap-[3px]" role="img" aria-label={`Qualidade nos últimos ${DIAS_HISTORICO} dias`}>
                  {h.map((nv, i) => (
                    <span
                      key={dias[i]}
                      title={`${dias[i].split("-").reverse().join("/")}: ${nv ? COR[nv].nome : "sem leitura"}`}
                      className={`h-3 flex-1 rounded-[2px] ${nv ? COR[nv].bola : "bg-line"}`}
                    />
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-ink-2">
                  <span>{dias[0].split("-").reverse().slice(0, 2).join("/")}</span>
                  <span>pior qualidade de cada dia</span>
                  <span>hoje</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4">
        <h3 className="mb-2 text-sm font-semibold text-ink">Modelos de mensagem</h3>
        <ul className="space-y-1 text-sm">
          {contas.map(({ c, nivel, motivos }) => (
            <li key={c.waba_id} className="flex flex-wrap items-center gap-x-2">
              <Bola nivel={nivel} />
              <span className="text-ink">{c.nome ?? c.waba_id}</span>
              <span className="text-ink-2">
                · {c.modelos.toLocaleString("pt-BR")} modelos ·{" "}
                {motivos.length > 0 ? motivos.join(" · ") : "nenhum pausado, desativado ou com qualidade baixa"}
              </span>
            </li>
          ))}
        </ul>
        {s.modelos_problema.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs text-ink-2">
            {s.modelos_problema.slice(0, 30).map((m) => (
              <li key={m.template_id}>
                <span className="font-mono">{m.nome}</span> ({m.conta ?? "—"}): {m.status === "PAUSED" ? "pausado" : m.status === "DISABLED" ? "desativado" : m.status === "FLAGGED" ? "sinalizado" : "ativo"}
                {m.qualidade && ["YELLOW", "RED"].includes(m.qualidade) ? `, qualidade ${nomeQualidade(m.qualidade).toLowerCase()}` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 text-xs text-ink-2">
        Fonte: Meta (Graph API, números e modelos de cada conta do WhatsApp), lida de hora em hora, só leitura. Limite =
        quantas pessoas diferentes o número pode chamar com modelo em 24 h. Última leitura: {quando(s.atualizado_em)}.
      </p>
    </Card>
  );
}
