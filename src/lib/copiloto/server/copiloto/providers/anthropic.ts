import Anthropic from "@anthropic-ai/sdk";
import type { CopilotUsage } from "../../../shared/contract";
import { CARD_JSON_SCHEMA } from "../schema";

export interface ModelResult {
  raw: unknown;
  model: string;
  usage?: CopilotUsage;
}

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  effort: "low" | "medium" | "high";
  /** Modelo que assume se o principal recusar por política (fallback do servidor da Anthropic). */
  fallbackModel?: string;
  timeoutMs: number;
}

/** Fábrica injetável (os testes trocam por um falso). */
export type AnthropicFactory = (apiKey: string, timeoutMs: number) => Pick<Anthropic, "beta">;

export const defaultAnthropicFactory: AnthropicFactory = (apiKey, timeoutMs) =>
  new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 0 });

export async function callAnthropic(
  system: string,
  user: string,
  opts: AnthropicOptions,
  factory: AnthropicFactory = defaultAnthropicFactory,
): Promise<ModelResult> {
  const client = factory(opts.apiKey, opts.timeoutMs);
  const msg = await client.beta.messages.create({
    model: opts.model,
    max_tokens: 4000,
    // System estável e cacheado por 1h: numa call de 60 min só a 1ª leitura paga o roteiro cheio.
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: user }],
    thinking: { type: "adaptive" },
    output_config: {
      effort: opts.effort,
      format: {
        type: "json_schema",
        schema: CARD_JSON_SCHEMA as unknown as Record<string, unknown>,
      },
    },
    ...(opts.fallbackModel
      ? {
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: [{ model: opts.fallbackModel }],
        }
      : {}),
  });
  if (msg.stop_reason === "refusal") throw new Error("modelo recusou (refusal)");
  const text = msg.content
    .filter((b): b is Extract<(typeof msg.content)[number], { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("");
  if (!text) throw new Error(`resposta sem texto (stop_reason=${msg.stop_reason})`);
  const u = msg.usage;
  return {
    raw: JSON.parse(text),
    model: msg.model || opts.model,
    usage: {
      input_tokens: u.input_tokens ?? 0,
      output_tokens: u.output_tokens ?? 0,
      cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
      cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
    },
  };
}
