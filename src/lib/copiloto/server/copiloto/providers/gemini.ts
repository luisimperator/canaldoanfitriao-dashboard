import type { ModelResult } from "./anthropic";
import { CARD_JSON_SCHEMA } from "../schema";

/** Gemini não aceita additionalProperties no responseSchema: remove recursivamente. */
export function toGeminiSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(toGeminiSchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "additionalProperties") continue;
    out[k] = toGeminiSchema(v);
  }
  return out;
}

/**
 * Fallback OPCIONAL (só se GEMINI_API_KEY existir e a Anthropic falhar ou não estiver
 * configurada). O card informa provider/model, então fica claro qual modelo respondeu.
 */
export async function callGemini(
  system: string,
  user: string,
  opts: { apiKey: string; model: string; timeoutMs: number },
  fetchImpl: typeof fetch = fetch,
): Promise<ModelResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:generateContent`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": opts.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(CARD_JSON_SCHEMA),
          maxOutputTokens: 4000,
        },
      }),
    });
    if (!res.ok) throw new Error(`gemini HTTP ${res.status}`);
    const j = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new Error("gemini sem texto");
    return {
      raw: JSON.parse(text),
      model: opts.model,
      usage: {
        input_tokens: j.usageMetadata?.promptTokenCount ?? 0,
        output_tokens: j.usageMetadata?.candidatesTokenCount ?? 0,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    };
  } finally {
    clearTimeout(t);
  }
}
