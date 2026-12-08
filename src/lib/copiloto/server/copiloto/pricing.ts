import type { CopilotUsage } from "../../shared/contract";

/** US$ por milhão de tokens (tabela da Anthropic de 2026-11; Gemini aproximado). */
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite1h: number }> =
  {
    "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2, cacheWrite1h: 8 },
    "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1, cacheWrite1h: 4 },
    "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite1h: 0.2 },
    "claude-opus-4-8": { in: 5, out: 25, cacheRead: 0.5, cacheWrite1h: 10 },
  };

export function estimateCostUsd(model: string, u: CopilotUsage | undefined): number | undefined {
  const p = PRICES[model];
  if (!p || !u) return undefined;
  const c =
    (u.input_tokens * p.in +
      u.output_tokens * p.out +
      u.cache_read_input_tokens * p.cacheRead +
      u.cache_creation_input_tokens * p.cacheWrite1h) /
    1_000_000;
  return Math.round(c * 10000) / 10000;
}
