import type { CopilotRequest, ModeId } from "../../shared/contract";
import { MODES } from "../../shared/modes";
import { PROMPTS, PROMPTS_VERSION } from "../prompts.generated";

export { PROMPTS_VERSION };

/**
 * System prompt = regras comuns (_base) + roteiro do modo + lista de ids válidos.
 * É estável por modo (não tem hora nem dado do lead) pra aproveitar o cache de prompt.
 */
export function buildSystemPrompt(mode: ModeId): string {
  const def = MODES[mode];
  const roteiro = PROMPTS[mode];
  if (!roteiro) throw new Error(`prompt do modo ${mode} ausente`);
  const ids = def.steps.map((s) => `${s.id} = ${s.nome}`).join("\n");
  return [
    PROMPTS._base,
    roteiro,
    `## Ids válidos de etapa (use exatamente estes)\n${ids}`,
    def.status === "placeholder"
      ? "Observação: este modo está com roteiro PROVISÓRIO; siga a escada de dor padrão."
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Mensagem do usuário: tudo o que muda a cada chamada (fica fora do cache). */
export function buildUserMessage(req: CopilotRequest): string {
  const cumpridos = req.cumpridos.length ? req.cumpridos.join(", ") : "nenhum ainda";
  return [
    `Vendedor (host): ${req.hostName}`,
    `Tempo de call: ${req.elapsedMin} min. Fala do vendedor até aqui: ${req.hostTalkPct}%.`,
    `Etapas já marcadas como cumpridas: ${cumpridos}`,
    `## Ficha do lead\n${req.ficha.trim() || "(sem ficha)"}`,
    `## Resumo acumulado da call\n${req.resumo.trim() || "(vazio: primeira leitura)"}`,
    `## Últimas falas (legenda automática)\n${req.transcript.trim() || "(ainda sem fala)"}`,
    "Devolva o card em JSON.",
  ].join("\n\n");
}
