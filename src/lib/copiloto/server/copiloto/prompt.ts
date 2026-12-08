import type { CopilotRequest, ModeId } from "../../shared/contract";
import { MODES } from "../../shared/modes";
import { PROMPTS, PROMPTS_VERSION, PROVAS } from "../prompts.generated";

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
    bibliotecaDeProvas(),
    `## Ids válidos de etapa (use exatamente estes)\n${ids}`,
    `LIBERAÇÃO neste modo: ${def.liberaProdutoApos} (antes dela, nada de produto na próxima pergunta).`,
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

/** Biblioteca de provas em texto compacto (estável, entra no cache do system prompt). */
export function bibliotecaDeProvas(): string {
  const linhas = PROVAS.map(
    (p) =>
      `- id: ${p.id} | ${p.nome} | produto: ${p.produto} | perfil: ${p.perfil.imoveis}; ${p.perfil.tipo}; ${p.perfil.cidade} | dor: ${p.dor} | casa com: ${p.casa_com} | frase: ${p.frase}`,
  );
  return [
    "## Biblioteca de provas (casos REAIS que foram ao ar; use só estes ids)",
    ...linhas,
  ].join("\n");
}
