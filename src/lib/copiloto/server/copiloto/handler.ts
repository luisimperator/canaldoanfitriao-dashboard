/**
 * Handler da rota POST /api/copiloto, sem dependência de framework (Request -> Response).
 * No painel (Next.js) a rota só reexporta isto: ver painel/route.ts e docs/BACKEND.md.
 *
 * Segurança:
 * - Token obrigatório no header `x-copiloto-token` (ou `Authorization: Bearer`), comparado
 *   em tempo constante com COPILOTO_TOKEN. Sem COPILOTO_TOKEN configurado, a rota fica fechada.
 * - A chave do modelo (ANTHROPIC_API_KEY / GEMINI_API_KEY) só existe aqui, no servidor.
 */
import { timingSafeEqual } from "node:crypto";
import type { CopilotErr, CopilotOk, CopilotRequest } from "../../shared/contract";
import { parseCopilotRequest } from "./validate";
import { buildSystemPrompt, buildUserMessage, PROMPTS_VERSION } from "./prompt";
import { normalizeCard } from "./normalize";
import { estimateCostUsd } from "./pricing";
import {
  callAnthropic,
  defaultAnthropicFactory,
  type AnthropicFactory,
  type ModelResult,
} from "./providers/anthropic";
import { callGemini } from "./providers/gemini";

export interface CopilotoEnv {
  COPILOTO_TOKEN?: string;
  /** Chave própria do copiloto; se vazia usa ANTHROPIC_API_KEY (a do painel). */
  COPILOTO_ANTHROPIC_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  COPILOTO_MODEL?: string;
  COPILOTO_EFFORT?: string;
  /** "anthropic" (padrão) | "gemini" (força o Gemini). */
  COPILOTO_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  COPILOTO_GEMINI_MODEL?: string;
  /** Intervalo mínimo entre chamadas por token, em ms (padrão 8000). */
  COPILOTO_MIN_INTERVAL_MS?: string;
  /** Aceita process.env direto (Next.js). */
  [k: string]: string | undefined;
}

export interface CopilotoDeps {
  anthropicFactory?: AnthropicFactory;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export const DEFAULT_MODEL = "claude-opus-5-5";
export const DEFAULT_FALLBACK_MODEL = "claude-opus-4-8";
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-copiloto-token, authorization",
  "access-control-max-age": "600",
};

function json(status: number, body: CopilotOk | CopilotErr | Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...CORS,
    },
  });
}

function err(status: number, code: CopilotErr["code"], error: string): Response {
  return json(status, { ok: false, code, error });
}

export function tokenMatches(given: string | null, expected: string | undefined): boolean {
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readToken(req: Request): string | null {
  const h = req.headers.get("x-copiloto-token");
  if (h) return h.trim();
  const auth = req.headers.get("authorization");
  return auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
}

// Limite simples por instância (serverless: não é global, mas segura loop de cliente com bug).
const lastCall = new Map<string, number>();

export async function handleCopiloto(
  req: Request,
  env: CopilotoEnv,
  deps: CopilotoDeps = {},
): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") {
    // Diagnóstico sem segredo: a extensão usa pra testar a conexão nas Opções.
    const token = readToken(req);
    if (!tokenMatches(token, env.COPILOTO_TOKEN)) return err(401, "unauthorized", "token inválido");
    return json(200, {
      ok: true,
      service: "copiloto",
      prompts: PROMPTS_VERSION,
      provider: providerOf(env),
      model: providerOf(env) === "gemini" ? geminiModel(env) : env.COPILOTO_MODEL || DEFAULT_MODEL,
    });
  }
  if (req.method !== "POST") return err(405, "bad_request", "use POST");

  if (!env.COPILOTO_TOKEN)
    return err(503, "not_configured", "COPILOTO_TOKEN não configurado no servidor");
  const token = readToken(req);
  if (!tokenMatches(token, env.COPILOTO_TOKEN)) return err(401, "unauthorized", "token inválido");

  const now = deps.now ?? Date.now;
  const minGap = Number(env.COPILOTO_MIN_INTERVAL_MS ?? 8000);
  const prev = lastCall.get(token!) ?? 0;
  if (now() - prev < minGap)
    return err(429, "rate_limited", "espere alguns segundos entre leituras");
  lastCall.set(token!, now());

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err(400, "bad_request", "JSON inválido");
  }
  const parsed = parseCopilotRequest(body);
  if (!parsed.ok) return err(400, "bad_request", parsed.error);

  const t0 = now();
  try {
    const { result, provider } = await runModel(parsed.req, env, deps);
    const card = normalizeCard(result.raw, parsed.req.mode);
    return json(200, {
      ok: true,
      mode: parsed.req.mode,
      card,
      provider,
      model: result.model,
      latency_ms: now() - t0,
      usage: result.usage,
      cost_usd: estimateCostUsd(result.model, result.usage),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[copiloto] falha no modelo:", msg);
    if (msg === "not_configured")
      return err(503, "not_configured", "nenhuma chave de modelo configurada no servidor");
    return err(502, "upstream", `falha no modelo: ${msg.slice(0, 200)}`);
  }
}

function providerOf(env: CopilotoEnv): "anthropic" | "gemini" {
  if (env.COPILOTO_PROVIDER === "gemini") return "gemini";
  if (anthropicKey(env)) return "anthropic";
  return env.GEMINI_API_KEY ? "gemini" : "anthropic";
}

const anthropicKey = (env: CopilotoEnv) =>
  env.COPILOTO_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY || "";
const geminiModel = (env: CopilotoEnv) => env.COPILOTO_GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

async function runModel(
  req: CopilotRequest,
  env: CopilotoEnv,
  deps: CopilotoDeps,
): Promise<{ result: ModelResult; provider: "anthropic" | "gemini" }> {
  const system = buildSystemPrompt(req.mode);
  const user = buildUserMessage(req);
  const gemini = () =>
    callGemini(
      system,
      user,
      { apiKey: env.GEMINI_API_KEY!, model: geminiModel(env), timeoutMs: 20000 },
      deps.fetchImpl,
    );

  if (providerOf(env) === "gemini") {
    if (!env.GEMINI_API_KEY) throw new Error("not_configured");
    return { result: await gemini(), provider: "gemini" };
  }
  const key = anthropicKey(env);
  if (!key) throw new Error("not_configured");
  const effort = (
    ["low", "medium", "high"].includes(env.COPILOTO_EFFORT ?? "") ? env.COPILOTO_EFFORT : "low"
  ) as "low" | "medium" | "high";
  try {
    const result = await callAnthropic(
      system,
      user,
      {
        apiKey: key,
        model: env.COPILOTO_MODEL || DEFAULT_MODEL,
        effort,
        fallbackModel: DEFAULT_FALLBACK_MODEL,
        timeoutMs: 25000,
      },
      deps.anthropicFactory ?? defaultAnthropicFactory,
    );
    return { result, provider: "anthropic" };
  } catch (e) {
    if (!env.GEMINI_API_KEY) throw e;
    console.error(
      "[copiloto] anthropic falhou, caindo pro gemini:",
      e instanceof Error ? e.message : e,
    );
    return { result: await gemini(), provider: "gemini" };
  }
}

/** Só pra testes. */
export function _resetRateLimit(): void {
  lastCall.clear();
}
