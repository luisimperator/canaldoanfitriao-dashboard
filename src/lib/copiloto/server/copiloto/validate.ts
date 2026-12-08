import { LIMITS, type CopilotRequest } from "../../shared/contract";
import { isModeId } from "../../shared/modes";

/** Corta pelo começo, mantendo as falas mais recentes e começando numa linha inteira. */
export function tailChars(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(text.length - max);
  const nl = cut.indexOf("\n");
  return nl >= 0 && nl < 400 ? cut.slice(nl + 1) : cut;
}

function str(x: unknown, max: number): string {
  return typeof x === "string" ? x.slice(0, max) : "";
}

function num(x: unknown, min: number, max: number): number {
  const n = typeof x === "number" && Number.isFinite(x) ? x : 0;
  return Math.min(max, Math.max(min, n));
}

export type Parsed = { ok: true; req: CopilotRequest } | { ok: false; error: string };

/** Valida e normaliza o corpo do POST. Nunca confia no cliente: corta tudo de novo. */
export function parseCopilotRequest(body: unknown): Parsed {
  if (!body || typeof body !== "object") return { ok: false, error: "corpo JSON ausente" };
  const b = body as Record<string, unknown>;
  if (!isModeId(b.mode)) return { ok: false, error: "mode inválido (mentoria | a5e | gigantes)" };
  const transcript = typeof b.transcript === "string" ? b.transcript : "";
  const cumpridos = Array.isArray(b.cumpridos)
    ? b.cumpridos
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.slice(0, 12))
        .slice(0, LIMITS.cumpridos)
    : [];
  return {
    ok: true,
    req: {
      mode: b.mode,
      ficha: str(b.ficha, LIMITS.ficha),
      transcript: tailChars(transcript, LIMITS.transcriptChars),
      resumo: str(b.resumo, LIMITS.resumoChars),
      cumpridos,
      hostName: str(b.hostName, LIMITS.hostName) || "Vendedor",
      elapsedMin: Math.round(num(b.elapsedMin, 0, 600)),
      hostTalkPct: Math.round(num(b.hostTalkPct, 0, 100)),
    },
  };
}
