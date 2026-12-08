/**
 * Modos do copiloto (um por oferta). Cada modo tem a sua escada de etapas.
 * O TEXTO do roteiro que o modelo lê fica em prompts/<modo>.md; aqui ficam só
 * os ids/nomes (checklist do side panel) e as regras que o cliente aplica
 * sozinho, sem IA (alerta "solução antes da dor").
 *
 * Os ids precisam bater com os ids citados em prompts/<modo>.md
 * (há teste em tests/unit/modes.test.ts).
 */
import type { ModeId } from "./contract";

export interface Step {
  id: string;
  nome: string;
  /** Rótulo curto pro checklist. */
  curto: string;
  /** true = degrau da escada de dor (a "Próxima pergunta" só pode vir daqui até o compromisso). */
  dor?: boolean;
}

export interface ModeDef {
  id: ModeId;
  nome: string;
  status: "pronto" | "placeholder";
  steps: Step[];
  /** Id do degrau a partir do qual falar de produto é permitido. */
  liberaProdutoApos: string;
  /** Termos que indicam o vendedor apresentando produto/solução. */
  termosProduto: string[];
}

const ESCADA_PADRAO: Step[] = [
  { id: "ABERTURA", nome: "Abertura + contrato", curto: "Abertura" },
  { id: "N", nome: "Os 4 números", curto: "4 números" },
  { id: "I", nome: "Número indigno + duas formas", curto: "Indigno" },
  { id: "D1", nome: "Degrau 1: Admitir", curto: "D1 Admitir", dor: true },
  { id: "D2", nome: "Degrau 2: Relevância (quanto custa)", curto: "D2 Custo", dor: true },
  { id: "D3", nome: "Degrau 3: Passado (o que tentou)", curto: "D3 Passado", dor: true },
  { id: "D4", nome: "Degrau 4: Destino (meta e o que muda)", curto: "D4 Destino", dor: true },
  { id: "D5", nome: "Degrau 5: Caminho atual não leva", curto: "D5 Não chega", dor: true },
  { id: "D6", nome: "Degrau 6: Compromisso (quando começa)", curto: "D6 Quando", dor: true },
  { id: "CONTA", nome: "Conta ao vivo", curto: "Conta" },
  { id: "RECAP", nome: "Recapitulação + nota", curto: "Recap" },
  { id: "DECISOR", nome: "Quem decide junto", curto: "Decisor" },
  { id: "OFERTA", nome: "Recomendação e entregáveis", curto: "Oferta" },
  { id: "PRECO", nome: "Âncora, preço e silêncio", curto: "Preço" },
  { id: "OBJ", nome: "Objeções", curto: "Objeções" },
  { id: "FECHA", nome: "Fechamento com data marcada", curto: "Fecha" },
];

/**
 * Etapas do roteiro OFICIAL do time comercial do Canal (painel do CdA): as 8 etapas do CLOSER,
 * iguais no A5E (/roteiro-sales-call-nova) e no Gigantes (/roteiro-sales-call-gigantes).
 * Fonte única: o texto de cada modo está em prompts/a5e.md e prompts/gigantes.md, copiado do painel
 * (snapshot em prompts/fonte/). Correção do Fernando 08/12/2026 01h59: "Já temos um roteiro pro
 * A5E e outro pro Gigantes". Produto só depois da TRANSICAO (o "combinado"): a etapa 5 é a primeira
 * em que a comunidade / o Gigantes aparece.
 */
const ETAPAS_CLOSER: Step[] = [
  {
    id: "CLARIFICAR",
    nome: "1 Clarificar: por que está aqui (ficha do Téo + o que mais pesa)",
    curto: "1 Clarificar",
    dor: true,
  },
  {
    id: "ROTULAR",
    nome: '2 Rotular: hoje / meta / o que está no caminho, "é isso?"',
    curto: "2 Rotular",
    dor: true,
  },
  {
    id: "CICLO",
    nome: "3 Ciclo da dor: o que tentou, quem decide, números, perna bamba",
    curto: "3 Ciclo da dor",
    dor: true,
  },
  {
    id: "TRANSICAO",
    nome: '4 Transição: "posso te mostrar?" + combinado dos dois sentimentos',
    curto: "4 Transição",
  },
  { id: "VIAGEM", nome: "5 Vender a viagem: resultado, não módulo", curto: "5 Viagem" },
  {
    id: "FECHAMENTO",
    nome: '6 Fechamento: resumo, dor, "faz sentido?", preço + garantia',
    curto: "6 Fechamento",
  },
  {
    id: "OBJECOES",
    nome: "7 Objeções: acolher, descobrir, isolar, prova, pedir de novo",
    curto: "7 Objeções",
  },
  {
    id: "DEPOIS",
    nome: "8 Depois do sim: reforçar a decisão, comprovante",
    curto: "8 Depois do sim",
  },
];

const TERMOS_COMUNS = [
  "mentoria",
  "acompanhamento",
  "rômulo",
  "romulo",
  "especialista",
  "nosso curso",
  "os cursos",
  "a gente oferece",
  "plataforma",
  "pricelabs",
  "stays",
  "max",
  "investimento",
  "parcela",
  "à vista",
  "garantia",
];

export const MODES: Record<ModeId, ModeDef> = {
  mentoria: {
    id: "mentoria",
    nome: "Mentoria Alfaiate",
    status: "pronto",
    steps: ESCADA_PADRAO,
    liberaProdutoApos: "D6",
    termosProduto: [...TERMOS_COMUNS, "alfaiate", "raio-x", "raio x", "plano de ação"],
  },
  a5e: {
    id: "a5e",
    nome: "Anfitrião 5 Estrelas (A5E)",
    status: "pronto",
    steps: ETAPAS_CLOSER,
    liberaProdutoApos: "TRANSICAO",
    termosProduto: [
      ...TERMOS_COMUNS,
      "a5e",
      "5 estrelas",
      "cinco estrelas",
      "comunidade",
      "aulas gravadas",
      "trailer",
      "três pernas",
      "3 pernas",
      "owner pro",
      "booking",
    ],
  },
  gigantes: {
    id: "gigantes",
    nome: "Gigantes da Temporada",
    status: "pronto",
    steps: ETAPAS_CLOSER,
    liberaProdutoApos: "TRANSICAO",
    termosProduto: [
      ...TERMOS_COMUNS,
      "gigantes",
      "módulo",
      "modulo",
      "masterclass",
      "modelo de contrato",
      "laudo",
      "concierge",
    ],
  },
};

export const MODE_IDS = Object.keys(MODES) as ModeId[];

export function isModeId(x: unknown): x is ModeId {
  return typeof x === "string" && (MODE_IDS as string[]).includes(x);
}

export function stepIndex(mode: ModeId, id: string): number {
  return MODES[mode].steps.findIndex((s) => s.id === id);
}
