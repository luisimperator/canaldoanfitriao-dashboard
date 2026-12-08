/**
 * Contrato entre a extensão (side panel) e o backend (/api/copiloto).
 * Este arquivo é copiado tal e qual para o painel (src/lib/copiloto/shared/).
 * Qualquer mudança aqui exige: rodar `npm test`, atualizar docs/BACKEND.md e
 * sincronizar o painel (scripts/sync-painel.sh).
 */

export type ModeId = "mentoria" | "a5e" | "gigantes";

/** Limites de tamanho aplicados no cliente E no servidor (o servidor corta de novo). */
export const LIMITS = {
  /** Só as últimas ~8 mil letras da transcrição vão pro modelo (custo/latência). */
  transcriptChars: 8000,
  /** Resumo acumulado que o próprio modelo devolve e o cliente reenvia. */
  resumoChars: 2500,
  ficha: 3000,
  hostName: 60,
  cumpridos: 40,
} as const;

/** Uma fala já consolidada (falante + texto + início/fim relativos ao começo da call). */
export interface TranscriptEntry {
  id: string;
  speaker: string;
  text: string;
  /** ms desde o início da captura */
  tStart: number;
  tEnd: number;
  source: "meet" | "teams" | "manual" | "fake";
}

export interface CopilotRequest {
  mode: ModeId;
  /** Ficha do lead colada pelo vendedor (formulário, anotações). */
  ficha: string;
  /** Transcrição já formatada "[mm:ss] Nome: texto", uma fala por linha. */
  transcript: string;
  /** Resumo acumulado devolvido na chamada anterior (vazio na primeira). */
  resumo: string;
  /** Ids dos degraus que o cliente já marcou como cumpridos. */
  cumpridos: string[];
  /** Como o vendedor aparece na legenda (ex.: "Fernando"). */
  hostName: string;
  /** Minutos desde o início da captura. */
  elapsedMin: number;
  /** % de fala do vendedor (0-100), medido no cliente. */
  hostTalkPct: number;
}

/** Um caso real da biblioteca (prompts/provas.json): só o que foi ao ar, com link e minuto. */
export interface Prova {
  id: string;
  /** Como aparece publicamente (episódio/depoimento). */
  nome: string;
  produto: string;
  perfil: { imoveis: string; tipo: string; cidade: string };
  /** A dor que esse caso responde. */
  dor: string;
  /** Sinais do lead que fazem esse caso ser o mais parecido. */
  casa_com: string;
  /** Frase pronta pro vendedor contar em 1 linha. */
  frase: string;
  /** Trecho exato da fala no vídeo. */
  trecho: string;
  /** Minuto do trecho no vídeo (texto, ex.: "1:05:17"). */
  minuto: string;
  /** Link pra abrir (YouTube com &t= ou Dropbox). */
  link: string;
  fonte: string;
}

/** Prova escolhida pro card: id da biblioteca + frase adaptada; nome/link/minuto vêm SEMPRE da biblioteca. */
export interface ProvaCard {
  id: string;
  nome: string;
  produto: string;
  frase: string;
  link: string;
  minuto: string;
}

export interface CopilotCard {
  etapa_atual: { id: string; nome: string };
  /** Frase pronta pro vendedor falar AGORA: o próximo degrau da escada de dor. */
  proxima_pergunta: string;
  /** Uma linha: por que essa pergunta agora (qual objetivo do degrau falta). */
  por_que: string;
  falta_pegar: string[];
  cuidado: { sinal: string; tecnica: string };
  /** Degraus que a transcrição mostra cumpridos nesta janela, com a evidência (frase do lead). */
  cumpridos_agora: { id: string; evidencia: string }[];
  /** true se o vendedor está explicando produto/solução antes do compromisso (D6). */
  solucao_antes_da_dor: boolean;
  /** Resumo acumulado da call (números, dores, meta, decisor) pra próxima chamada. */
  resumo: string;
  /** Caso real mais parecido com o lead AGORA (só da biblioteca), ou null se nenhum casa. */
  prova: ProvaCard | null;
}

export interface CopilotUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export interface CopilotOk {
  ok: true;
  mode: ModeId;
  card: CopilotCard;
  provider: "anthropic" | "gemini";
  model: string;
  latency_ms: number;
  usage?: CopilotUsage;
  /** Custo estimado desta chamada em US$ (tabela de preços em server/copiloto/pricing.ts). */
  cost_usd?: number;
}

export interface CopilotErr {
  ok: false;
  error: string;
  code: "unauthorized" | "bad_request" | "not_configured" | "upstream" | "rate_limited";
}

export type CopilotResponse = CopilotOk | CopilotErr;
