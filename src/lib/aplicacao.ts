// Formulário público de APLICAÇÃO da Mentoria Alfaiate
// (link.canaldoanfitriao.com.br/aplicacao, Fernando 07/12 13h17: "O próximo
// passo: querem fechar? E manda um formulário de application"). Genérico, serve
// pra qualquer lead: ?lead=<slug> marca a origem (ex.: ?lead=mauro-luiza, que vem
// do slide final do deck do Mauro). Uma pergunta por tela, salva a cada passo em
// public.aplicacoes (só gestor lê, aba Aplicações da mentoria). Quando a pessoa
// envia, o robô local do Foley (foley-aplicacao-aviso) avisa no grupo High Ticket.

export type Pergunta = {
  id: string;
  titulo: string;
  ajuda?: string;
  tipo: "texto" | "tel" | "email" | "longo" | "opcao";
  opcoes?: string[];
  placeholder?: string;
};

export const PERGUNTAS: Pergunta[] = [
  { id: "nome", titulo: "Seu nome completo", tipo: "texto", placeholder: "Seu nome" },
  { id: "whatsapp", titulo: "Seu WhatsApp com DDD", ajuda: "É por ele que o Fernando te chama.", tipo: "tel", placeholder: "(11) 91234-5678" },
  { id: "email", titulo: "Seu melhor e-mail", tipo: "email", placeholder: "voce@email.com" },
  {
    id: "decisores",
    titulo: "Quem mais decide e vai participar da mentoria?",
    ajuda: "Nomes de quem entra com você (sócio, cônjuge, gerente). Se for só você, escreve \"só eu\".",
    tipo: "texto",
    placeholder: "Ex.: Luiza e Vinícius",
  },
  {
    id: "cidade_imoveis",
    titulo: "Em que cidade vocês operam e com quantos imóveis hoje?",
    tipo: "texto",
    placeholder: "Ex.: Viçosa/MG, 46 studios",
  },
  {
    id: "modelo",
    titulo: "Os imóveis são:",
    tipo: "opcao",
    opcoes: ["Próprios", "De terceiros (administração)", "Aluguel fixo / sublocação", "Uma mistura desses"],
  },
  {
    id: "faturamento_faixa",
    titulo: "Quanto a operação fatura por mês, em média?",
    tipo: "opcao",
    // Mesmas faixas do /diagnostico (src/lib/diagnostico.ts).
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
  { id: "meta_12m", titulo: "O que vocês querem que esteja diferente daqui a 12 meses?", tipo: "longo", placeholder: "Conta com as suas palavras" },
  { id: "trava", titulo: "O que mais trava a operação hoje?", tipo: "longo", placeholder: "Conta com as suas palavras" },
  { id: "pagamento", titulo: "Forma de pagamento preferida", tipo: "opcao", opcoes: ["R$ 20.000 à vista", "12x de R$ 2.000"] },
  { id: "inicio", titulo: "Quando vocês querem começar?", tipo: "opcao", opcoes: ["Ainda em dezembro", "Janeiro", "Depois"] },
  { id: "por_que_agora", titulo: "Por que agora?", tipo: "longo", placeholder: "O que fez vocês decidirem olhar pra isso agora" },
];

export const CAMPOS = PERGUNTAS.map((p) => p.id);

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

// Origem (?lead=): só letras minúsculas, números e hífen.
export function limpaLead(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase().slice(0, 60);
  return /^[a-z0-9][a-z0-9-]*$/.test(s) ? s : null;
}

export const WHATSAPP_FERNANDO = "5511961859863";
export const TEXTO_WHATSAPP_FIM = "Oi Fernando, acabei de mandar a aplicação da mentoria";
