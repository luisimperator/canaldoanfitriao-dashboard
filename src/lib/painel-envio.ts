import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Envio direto pelo painel (páginas WhatsApp do Max e do Téo): quem está
// logado escreve e manda a mensagem pro cliente. Tabela painel_envios
// (migração 0169) guarda quem mandou, quando e o que aconteceu.

export const MAX_TEXTO_ENVIO = 4000;
export const CAMPOS_ENVIO = "id, texto, autor_nome, status, detalhe, created_at, enviado_em";

export interface EnvioPainel {
  id: string;
  texto: string;
  autor_nome: string;
  status: "enviando" | "enviado" | "fora_janela" | "erro";
  detalhe: string | null;
  created_at: string;
  enviado_em: string | null;
}

// Nome que aparece no balão (e que o Max/Téo veem como "enviada pela equipe").
const NOMES: Record<string, string> = {
  "luis.imperator@gmail.com": "Fernando",
  "fernando@heavydrops.com.br": "Fernando",
  "gustavogap.alves@gmail.com": "Gusta",
  "romulesco@gmail.com": "Rômulo",
  "romuloponte@outlook.com": "Rômulo",
};

export function nomeDoAutor(email: string): string {
  const e = email.toLowerCase();
  if (NOMES[e]) return NOMES[e];
  const base = e.split("@")[0].split(/[._-]/)[0] || "Equipe";
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// ---------- ponte do Max (VPS) ----------
// Endereço (muda quando o túnel reinicia) e segredo ficam no Vault; a ponte
// confere a assinatura HMAC de cada chamada.
export interface RespostaPonte {
  status: number;
  body: Record<string, unknown>;
}

export async function chamarPonteMax(
  supabase: SupabaseClient,
  rota: "/painel/janela" | "/painel/enviar" | "/painel/modelos" | "/painel/modelo",
  corpo: Record<string, unknown>
): Promise<RespostaPonte> {
  const { data, error } = await supabase.rpc("max_ponte_config");
  if (error) throw new Error(`config da ponte: ${error.message}`);
  const cfg = (data ?? {}) as { url?: string | null; segredo?: string | null };
  if (!cfg.url || !cfg.segredo) throw new Error("ponte do Max sem endereço/segredo no Vault");
  const body = JSON.stringify(corpo);
  const ts = Math.floor(Date.now() / 1000).toString();
  const sig = "sha256=" + createHmac("sha256", cfg.segredo).update(`${ts}.${body}`).digest("hex");
  const res = await fetch(cfg.url + rota, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Painel-Ts": ts, "X-Painel-Assinatura": sig },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: j };
}
