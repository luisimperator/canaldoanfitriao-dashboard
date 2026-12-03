// Formulário público "Diagnóstico da sua operação de temporada"
// (link.canaldoanfitriao.com.br/diagnostico). Uma pergunta por tela; nome e
// WhatsApp primeiro, e a ficha é salva a cada passo (quem larga no meio fica
// "incompleto"). As fichas caem em public.diagnostico_fichas e aparecem na
// aba Fichas de diagnóstico do painel, só pra gestor. Nada aqui pode citar o
// produto que vem depois (pedido do Gusta, 03/12): texto, título e tags neutros.
import { createHash } from "node:crypto";

export type Pergunta = {
  id: string;
  titulo: string;
  ajuda?: string;
  tipo: "texto" | "tel" | "email" | "longo" | "opcao";
  opcoes?: string[];
  placeholder?: string;
};

export const PERGUNTAS: Pergunta[] = [
  { id: "nome", titulo: "Qual é o seu nome completo?", tipo: "texto", placeholder: "Seu nome" },
  { id: "whatsapp", titulo: "Seu WhatsApp com DDD", ajuda: "É por ele que a gente te chama.", tipo: "tel", placeholder: "(11) 91234-5678" },
  { id: "email", titulo: "Seu melhor e-mail", tipo: "email", placeholder: "voce@email.com" },
  { id: "cidade", titulo: "Em que cidade ou região ficam os seus imóveis?", tipo: "texto", placeholder: "Ex.: Ubatuba, litoral norte de SP" },
  {
    id: "imoveis_faixa",
    titulo: "Quantos imóveis você opera hoje?",
    tipo: "opcao",
    opcoes: ["Nenhum ainda", "1", "2 a 5", "6 a 10", "11 a 20", "21 a 30", "31 a 50", "Mais de 50"],
  },
  { id: "imoveis_tipo", titulo: "Os imóveis são:", tipo: "opcao", opcoes: ["Só meus", "Só de terceiros", "Meus e de terceiros"] },
  {
    id: "faturamento_faixa",
    titulo: "Quanto a operação fatura por mês, em média?",
    tipo: "opcao",
    opcoes: [
      "Ainda não alugo",
      "Até R$ 5 mil",
      "R$ 5 a 15 mil",
      "R$ 15 a 30 mil",
      "R$ 30 a 80 mil",
      "R$ 80 a 150 mil",
      "Acima de R$ 150 mil",
    ],
  },
  { id: "dificuldade", titulo: "Qual é a maior dificuldade da sua operação hoje?", tipo: "longo", placeholder: "Conta com as suas palavras" },
  { id: "meta_12m", titulo: "Onde você quer chegar nos próximos 12 meses?", tipo: "longo", placeholder: "Conta com as suas palavras" },
  { id: "horas_semana", titulo: "Quantas horas por semana você ainda passa na operação?", tipo: "opcao", opcoes: ["Até 10", "10 a 20", "20 a 40", "Mais de 40"] },
  {
    id: "investir",
    titulo: "Se o diagnóstico mostrar um caminho que faça sentido, você tem condição de investir na sua operação agora?",
    tipo: "opcao",
    opcoes: ["Sim", "Talvez, depende do que eu ver", "Não agora"],
  },
  { id: "decide_com", titulo: "Quem decide com você?", tipo: "opcao", opcoes: ["Só eu", "Sócio", "Cônjuge", "Outro"] },
  { id: "periodo", titulo: "Melhor período pra conversa", tipo: "opcao", opcoes: ["Manhã", "Tarde", "Noite"] },
];

export const CAMPOS = PERGUNTAS.map((p) => p.id);

const IMOVEIS_PERFIL = new Set(["6 a 10", "11 a 20", "21 a 30", "31 a 50", "Mais de 50"]);
const FATURAMENTO_PERFIL = new Set(["R$ 15 a 30 mil", "R$ 30 a 80 mil", "R$ 80 a 150 mil", "Acima de R$ 150 mil"]);

// Regra de passagem (aprovada pelo Gusta, 03/12):
// (imóveis >= 6 OU faturamento >= R$ 15 mil) E investir != "Não agora".
export function classifica(r: Record<string, string | undefined>): "perfil" | "sem_perfil" {
  const porte = IMOVEIS_PERFIL.has(r.imoveis_faixa ?? "") || FATURAMENTO_PERFIL.has(r.faturamento_faixa ?? "");
  return porte && r.investir !== "Não agora" ? "perfil" : "sem_perfil";
}

// Valida a resposta contra a pergunta (opção tem que ser uma das listadas).
export function limpaResposta(id: string, v: unknown): string | null {
  const p = PERGUNTAS.find((x) => x.id === id);
  if (!p || typeof v !== "string") return null;
  const s = v.trim().slice(0, p.tipo === "longo" ? 2000 : 200);
  if (!s) return null;
  if (p.tipo === "opcao") return p.opcoes!.includes(s) ? s : null;
  if (p.tipo === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s.toLowerCase() : null;
  if (p.tipo === "tel") return s.replace(/\D/g, "").length >= 10 ? s : null;
  return s;
}

// Chave do telefone igual à do painel (DDD + 8 últimos dígitos), pra cruzar com leads/compras.
export function chaveFone(tel: string | null | undefined): string | null {
  let d = (tel ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

// ---------- Mailchimp (lista Anfitrião 5 Estrelas, a mesma do resto do painel) ----------

export const TAG_BASE = "diagnostico-operacao";
export const TAG_STATUS = { perfil: "diag-perfil", sem_perfil: "diag-sem-perfil" } as const;

// NIMOVEIS (número) recebe o piso da faixa.
const PISO_IMOVEIS: Record<string, number> = {
  "Nenhum ainda": 0, "1": 1, "2 a 5": 2, "6 a 10": 6, "11 a 20": 11, "21 a 30": 21, "31 a 50": 31, "Mais de 50": 51,
};
// MMERGE16 ("Faturamento mensal Airbnb", dropdown com faixas diferentes das
// nossas): só preenche quando a nossa faixa cabe inteira numa opção da lista.
const FAT_MC: Record<string, string> = {
  "Ainda não alugo": "Ainda não faturo com Airbnb, mas gostaria",
  "Até R$ 5 mil": "De R$0 e R$10.000/mês",
  "R$ 15 a 30 mil": "De R$10.000 a R$30.000/mês",
  "Acima de R$ 150 mil": "Mais de R$100.000/mês",
};

function mcCfg() {
  const apiKey = process.env.MAILCHIMP_API_KEY;
  const listId = process.env.MAILCHIMP_LIST_ID;
  if (!apiKey || !listId) return null;
  const dc = apiKey.split("-").pop();
  return {
    base: `https://${dc}.api.mailchimp.com/3.0/lists/${listId}/members`,
    headers: {
      Authorization: `Basic ${Buffer.from(`anystring:${apiKey}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
  };
}

async function mcErro(r: Response): Promise<string> {
  const t = await r.text().catch(() => "");
  try {
    const j = JSON.parse(t);
    return `${r.status} ${j.title ?? ""}: ${j.detail ?? ""}`.slice(0, 300);
  } catch {
    return `${r.status} ${t.slice(0, 200)}`;
  }
}

/**
 * Contato na lista + tags do diagnóstico.
 * - Já existe (qualquer status, inclusive arquivado/descadastrado): NÃO mexe no
 *   status nem tira tag; só atualiza os campos (imóveis/faturamento/telefone) e
 *   acrescenta as tags.
 * - Novo: entra como "subscribed" (a lista não usa double opt-in; é o mesmo
 *   fluxo do resto do painel, ex. compradores da Imersão).
 */
export async function mailchimpDiagnostico(f: {
  email: string;
  nome?: string | null;
  whatsapp?: string | null;
  imoveis_faixa?: string | null;
  faturamento_faixa?: string | null;
  status: "perfil" | "sem_perfil";
}): Promise<{ ok: boolean; erro?: string; novo?: boolean }> {
  const cfg = mcCfg();
  if (!cfg) return { ok: false, erro: "MAILCHIMP_API_KEY/MAILCHIMP_LIST_ID ausentes" };
  const email = f.email.trim().toLowerCase();
  const url = `${cfg.base}/${createHash("md5").update(email).digest("hex")}`;

  const merge: Record<string, string | number> = {};
  const primeiro = (f.nome ?? "").trim().split(/\s+/)[0];
  if (primeiro) merge.FNAME = primeiro;
  if (f.whatsapp) merge.PHONE = f.whatsapp;
  if (f.imoveis_faixa && f.imoveis_faixa in PISO_IMOVEIS) merge.NIMOVEIS = PISO_IMOVEIS[f.imoveis_faixa];
  if (f.faturamento_faixa && FAT_MC[f.faturamento_faixa]) merge.MMERGE16 = FAT_MC[f.faturamento_faixa];

  const atual = await fetch(`${url}?fields=status`, { headers: cfg.headers, cache: "no-store" });
  let novo = false;
  if (atual.status === 404) {
    novo = true;
    let r = await fetch(cfg.base, {
      method: "POST",
      headers: cfg.headers,
      body: JSON.stringify({ email_address: email, status: "subscribed", merge_fields: merge }),
      cache: "no-store",
    });
    if (r.status === 400) {
      // Campo recusado (ex.: telefone em formato estranho): entra só com o e-mail.
      r = await fetch(cfg.base, {
        method: "POST",
        headers: cfg.headers,
        body: JSON.stringify({ email_address: email, status: "subscribed" }),
        cache: "no-store",
      });
    }
    if (!r.ok) return { ok: false, erro: `Mailchimp novo: ${await mcErro(r)}` };
  } else if (atual.ok) {
    const st = ((await atual.json().catch(() => ({}))) as { status?: string }).status;
    if (st !== "archived" && Object.keys(merge).length) {
      const r = await fetch(url, { method: "PATCH", headers: cfg.headers, body: JSON.stringify({ merge_fields: merge }), cache: "no-store" });
      // Campo recusado não impede as tags.
      if (!r.ok && r.status !== 400) return { ok: false, erro: `Mailchimp campos: ${await mcErro(r)}` };
    }
  } else {
    return { ok: false, erro: `Mailchimp leitura: ${await mcErro(atual)}` };
  }

  const r = await fetch(`${url}/tags`, {
    method: "POST",
    headers: cfg.headers,
    body: JSON.stringify({
      tags: [
        { name: TAG_BASE, status: "active" },
        { name: TAG_STATUS[f.status], status: "active" },
      ],
    }),
    cache: "no-store",
  });
  if (!r.ok) return { ok: false, erro: `Mailchimp tags: ${await mcErro(r)}`, novo };
  return { ok: true, novo };
}
