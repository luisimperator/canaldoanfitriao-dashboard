// Espelho da rota do painel do CdA: src/app/api/copiloto/route.ts
// (repo luisimperator/canaldoanfitriao-dashboard). NÃO é compilado neste repo:
// é copiado pelo scripts/sync-painel.sh junto com server/ e shared/ para
// src/lib/copiloto/. Toda a lógica fica em server/copiloto/handler.ts.
import { handleCopiloto } from "@/lib/copiloto/server/copiloto/handler";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

// Copiloto de vendas ao vivo (extensão do Chrome). Sem sessão do painel:
// exige o header x-copiloto-token (COPILOTO_TOKEN na Vercel). A chave da
// Anthropic fica só aqui no servidor (COPILOTO_ANTHROPIC_API_KEY ou ANTHROPIC_API_KEY).
export async function POST(req: Request) {
  return handleCopiloto(req, process.env);
}

export async function GET(req: Request) {
  return handleCopiloto(req, process.env);
}

export async function OPTIONS(req: Request) {
  return handleCopiloto(req, process.env);
}
