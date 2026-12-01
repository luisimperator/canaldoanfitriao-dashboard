// WhatsApp do Max (aba /whatsapp-max): limpeza das mensagens do espelho
// max_messages pra leitura humana.
//
// O espelho guarda o texto como o agente do Max recebeu/mandou. Aqui:
// - some o que é registro interno do agente (comando, lembrete, troca de
//   modelo), com a mesma regra da função SQL max_msg_interna();
// - arquivo que o cliente mandou vira "📎 nome.pdf" (o espelho guarda o
//   conteúdo extraído inteiro, que não interessa na leitura);
// - vídeo não analisado vira só "vídeo";
// - trecho de voz do Max ([[tts:text]]...[[/tts:text]]) vira "🔊 texto".

const INTERNA_RE: RegExp[] = [
  /^\s*exec (completed|failed|denied|started|timed out|aborted)\b/i,
  /^\s*\[cron:/,
  /^\s*(model switched from|selected model|model fallback)\b/i,
  /^\s*(NO_REPLY|HEARTBEAT_OK)\s*$/i,
  /^\s*system:\s/i,
  /^\s*\[(subagent|queued|system message)/i,
  /continuing your interrupted request/i,
];

export function msgInterna(body: string | null | undefined): boolean {
  if (!body) return false;
  return INTERNA_RE.some((re) => re.test(body));
}

function nomeArquivo(bruto: string): string {
  // "Guia_de_boas-vindas---e79315f0-5072-....pdf" -> "Guia de boas-vindas.pdf"
  const m = bruto.match(/^(.*?)---[0-9a-f-]{20,}(\.[A-Za-z0-9]{1,6})?$/);
  const base = m ? m[1] + (m[2] ?? "") : bruto;
  return base.replace(/_/g, " ").trim() || "arquivo";
}

export interface TextoLimpo {
  tx: string | null;
  arquivos: string[];
  video: boolean;
}

export function limparTexto(body: string | null | undefined): TextoLimpo {
  let t = body ?? "";
  const arquivos: string[] = [];
  let video = false;

  t = t.replace(/<file name="([^"]*)"[^>]*>[\s\S]*?(?:<\/file>|$)/g, (_, nome: string) => {
    arquivos.push(nomeArquivo(nome));
    return "";
  });
  t = t.replace(/<<<EXTERNAL_UNTRUSTED_CONTENT[\s\S]*?(?:<<<END_EXTERNAL_UNTRUSTED_CONTENT[^>]*>>>|$)/g, "");
  t = t.replace(/\[Video attachment not analyzed[^\]]*\]/gi, () => {
    video = true;
    return "";
  });
  t = t.replace(/\[\[tts:text\]\]([\s\S]*?)\[\[\/tts:text\]\]/gi, (_, fala: string) => `🔊 ${fala.trim()}`);
  t = t.replace(/\[\[(?:tts|reply_to|audio_as_voice)[^\]]*\]\]/gi, "");
  t = t.replace(/^\[audio transcrito\]\s*/i, "");
  // Ponte da API oficial (número novo): áudio chega como "🎤 transcrição" e
  // mídia sem legenda como "[image]".
  t = t.replace(/^🎤\s*/u, "");
  if (/^\s*\[(image|video|audio|document|sticker)\]\s*$/i.test(t)) t = "";
  if (/^\s*<contact>\s*$/.test(t)) t = "👤 contato compartilhado";
  t = t.replace(/\n{3,}/g, "\n\n").trim();
  return { tx: t || null, arquivos, video };
}

// Prévia de uma linha pra lista de conversas.
export function previa(body: string | null, tipo: string | null): string {
  const l = limparTexto(body);
  if (l.tx) return l.tx.replace(/\s+/g, " ").slice(0, 120);
  if (l.arquivos.length) return `📎 ${l.arquivos[0]}`;
  if (l.video || tipo === "video") return "🎥 vídeo";
  if (tipo === "audio") return "🎤 áudio";
  if (tipo === "image") return "📷 imagem";
  if (tipo === "document") return "📎 arquivo";
  return "";
}
