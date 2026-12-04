import { NextRequest, NextResponse } from "next/server";

// Link de agendamento que o Max manda pro lead (página /agendar). Pública:
// repassa pro Téo (/api/sync/teo), que tem a agenda e o convite do Teams, com
// o CRON_SECRET que o proxy exige em /api/sync. A regra de quem pode agendar
// (só quem conversou com o Max, pelo mesmo WhatsApp) fica lá.
//
// GET  → { horarios: [{ horario: "AAAA-MM-DDTHH:MM", especialista }] }
// POST { horario, nome, telefone, email } → { ok, horario, especialista, link }

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function cabecalhos(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.CRON_SECRET) h.Authorization = `Bearer ${process.env.CRON_SECRET}`;
  return h;
}

// No subdomínio de links, /api/sync não existe (vira slug de QR): o repasse
// vai sempre pro domínio do painel.
function destino(req: NextRequest, caminho: string): URL {
  const u = new URL(caminho, req.url);
  if (u.hostname.startsWith("link.")) u.hostname = u.hostname.replace(/^link\./, "painel.");
  return u;
}

async function repassar(r: Response): Promise<NextResponse> {
  const corpo = await r.json().catch(() => ({ error: "Agenda indisponível agora. Tente de novo em alguns minutos." }));
  return NextResponse.json(corpo, { status: r.ok ? 200 : r.status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: NextRequest) {
  const r = await fetch(destino(req, "/api/sync/teo?agenda=max"), { headers: cabecalhos(), cache: "no-store" }).catch(() => null);
  if (!r) return NextResponse.json({ error: "Agenda indisponível agora." }, { status: 503 });
  return repassar(r);
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  // Campo escondido da página: robô preenche, gente não.
  if (String(b.site ?? "").trim()) return NextResponse.json({ ok: true });
  const r = await fetch(destino(req, "/api/sync/teo"), {
    method: "POST",
    headers: cabecalhos(),
    body: JSON.stringify({
      acao: "agendar_max",
      horario: String(b.horario ?? "").slice(0, 16),
      nome: String(b.nome ?? "").slice(0, 120),
      telefone: String(b.telefone ?? "").slice(0, 40),
      email: String(b.email ?? "").slice(0, 160),
    }),
    cache: "no-store",
  }).catch(() => null);
  if (!r) return NextResponse.json({ error: "Agenda indisponível agora." }, { status: 503 });
  return repassar(r);
}
