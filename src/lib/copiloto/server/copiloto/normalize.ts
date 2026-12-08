import type { CopilotCard, ModeId, Prova, ProvaCard } from "../../shared/contract";
import { MODES } from "../../shared/modes";
import { PROVAS } from "../prompts.generated";

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.trim().slice(0, n) : "");

/**
 * Garante que o card que sai do servidor é sempre bem formado, mesmo se o
 * modelo devolver id inventado ou texto gigante. Ids fora do modo são descartados.
 */
export function normalizeCard(raw: unknown, mode: ModeId): CopilotCard {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const steps = MODES[mode].steps;
  const validIds = new Set(steps.map((s) => s.id));
  const etapa = (r.etapa_atual ?? {}) as Record<string, unknown>;
  const etapaId = validIds.has(String(etapa.id)) ? String(etapa.id) : (steps[0]?.id ?? "ABERTURA");
  const etapaNome = steps.find((s) => s.id === etapaId)?.nome ?? clip(etapa.nome, 60);
  const cuidado = (r.cuidado ?? {}) as Record<string, unknown>;
  const cumpridos = Array.isArray(r.cumpridos_agora) ? r.cumpridos_agora : [];
  const seen = new Set<string>();
  return {
    etapa_atual: { id: etapaId, nome: etapaNome },
    proxima_pergunta: clip(r.proxima_pergunta, 400),
    por_que: clip(r.por_que, 200),
    falta_pegar: (Array.isArray(r.falta_pegar) ? r.falta_pegar : [])
      .map((x) => clip(x, 80))
      .filter(Boolean)
      .slice(0, 4),
    cuidado: { sinal: clip(cuidado.sinal, 200), tecnica: clip(cuidado.tecnica, 300) },
    cumpridos_agora: cumpridos
      .map((c) => (c && typeof c === "object" ? (c as Record<string, unknown>) : {}))
      .map((c) => ({ id: String(c.id ?? ""), evidencia: clip(c.evidencia, 160) }))
      .filter((c) => validIds.has(c.id) && !seen.has(c.id) && (seen.add(c.id), true)),
    solucao_antes_da_dor: r.solucao_antes_da_dor === true,
    resumo: clip(r.resumo, 2500),
    prova: normalizeProva(r.prova),
  };
}

/**
 * Prova só sai se o id existir na biblioteca. Nome, produto, link e minuto vêm SEMPRE da
 * biblioteca (o modelo não consegue inventar link). A frase pode ser adaptada pelo modelo;
 * vazia, usa a da biblioteca.
 */
export function normalizeProva(raw: unknown, biblioteca: Prova[] = PROVAS): ProvaCard | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = clip(r.id, 60);
  const p = id ? biblioteca.find((x) => x.id === id) : undefined;
  if (!p) return null;
  return {
    id: p.id,
    nome: p.nome,
    produto: p.produto,
    frase: clip(r.frase, 260) || p.frase,
    link: p.link,
    minuto: p.minuto,
  };
}
