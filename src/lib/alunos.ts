// Aba Alunos (Gusta, 18/12): tipos e recortes usados pela lista e pela ficha.
// Os dados vêm das funções alunos_lista/alunos_ficha (só gestor, migração 0190).

export type ProdutoCompra = { p: string; d: string };

export type AlunoLinha = {
  contact_id: string;
  nome: string | null;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  imoveis: string | null;
  papel: string | null;
  produtos: ProdutoCompra[];
  ultimo_contato: string | null;
  meses_com_numeros: number;
  fatos: number;
  links: number;
  aulas: number;
  dados: number;
  total: number;
};

/** Ordenação da lista (?ordem=dados = mais dados coletados; Gusta, 18/12). */
export const ORDENS: { id: string; label: string }[] = [
  { id: "", label: "Último contato" },
  { id: "dados", label: "Mais dados coletados" },
];

/** Detalhe do placar de dados (título da coluna "Dados"). */
export function detalheDados(a: Pick<AlunoLinha, "fatos" | "meses_com_numeros" | "links" | "aulas">): string {
  const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;
  return [
    n(a.fatos, "dado preenchido", "dados preenchidos"),
    n(a.meses_com_numeros, "mês com números", "meses com números"),
    n(a.links, "link de anúncio/perfil", "links de anúncio/perfil"),
    n(a.aulas, "aula indicada", "aulas indicadas"),
  ].join(" · ");
}

export type Fato = {
  key: string;
  value: string | null;
  skipped: boolean;
  source: string;
  criado: string;
  atualizado: string;
};

export type Metrica = {
  mes: string;
  faturamento: number | null;
  ocupacao: number | null;
  diaria: number | null;
  source: string;
  atualizado: string;
};

export type Compra = {
  produto: string;
  grupo: string;
  data: string;
  valor: number | null;
  fonte: string;
  status: string;
  paga: boolean;
};

export type FichaAluno = {
  contato: {
    id: string;
    nome: string | null;
    telefone: string | null;
    emails: string[];
    desde: string;
    visto_em: string | null;
    usa_app: boolean;
    mensagens: number;
    ultimo_contato: string | null;
  };
  fatos: Fato[];
  historico: { key: string; de: string | null; para: string | null; em: string }[];
  metricas: Metrica[];
  compras: Compra[];
  aulas: { em: string; texto: string }[];
  anuncios: { em: string; texto: string }[];
};

/** Filtros de produto da lista. */
export const FILTROS_PRODUTO: { id: string; label: string }[] = [
  { id: "A5E", label: "A5E" },
  { id: "Gigantes", label: "Gigantes" },
  { id: "Black", label: "Black" },
  { id: "sem_compra", label: "Sem compra" },
];

/** Nome de cada dado que o Max coleta. */
export const ROTULO_FATO: Record<string, string> = {
  imoveis: "Imóveis",
  cidade: "Cidade",
  plataformas: "Plataformas",
  papel: "Papel (dono/gestor)",
  preco: "Como define o preço",
  desde: "Anfitrião desde",
  meta: "Meta",
};
export const ORDEM_FATO = ["imoveis", "cidade", "papel", "plataformas", "preco", "desde", "meta"];

export function valorFato(key: string, v: string | null): string {
  if (v == null || v === "") return "—";
  if (key === "plataformas") return v.split("|").filter(Boolean).join(", ");
  return v;
}

export function quando(iso: string | null, comHora = true): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    ...(comHora ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(iso));
}

export function dataBr(d: string | null): string {
  if (!d) return "—";
  const [y, m, dia] = d.slice(0, 10).split("-");
  return `${dia}/${m}/${y.slice(2)}`;
}

const URL_RE = /https?:\/\/[^\s<>()\]*"']+/g;

function limpa(t: string): string {
  return t
    .replace(URL_RE, "")
    .replace(/\*\*|__|\*/g, "")
    .replace(/^[\s\-•·>]+/, "")
    .replace(/[\s:→\-–—]+$/, "")
    .trim();
}

const CURSO: Record<string, string> = {
  "anfitriao-5-estrelas": "Anfitrião 5 Estrelas",
  "gigantes-da-temporada": "Gigantes da Temporada",
};

export type AulaIndicada = { url: string; titulo: string; curso: string | null; primeira: string; vezes: number };

/** Links de aula (Nutror) que o Max mandou na conversa, com o título da linha. */
export function aulasIndicadas(msgs: { em: string; texto: string }[]): AulaIndicada[] {
  const porUrl = new Map<string, AulaIndicada>();
  for (const m of msgs) {
    const linhas = (m.texto ?? "").split("\n");
    linhas.forEach((linha, i) => {
      for (const bruto of linha.match(URL_RE) ?? []) {
        if (!bruto.includes("nutror.com/curso/")) continue;
        const url = bruto.replace(/[.,;:!?]+$/, "");
        let titulo = limpa(linha);
        for (let j = i - 1; !titulo && j >= 0 && j >= i - 2; j--) titulo = limpa(linhas[j]);
        const slug = url.match(/\/curso\/[^/]+\/([^/]+)\//)?.[1] ?? null;
        const antes = porUrl.get(url);
        if (antes) {
          antes.vezes += 1;
          if (m.em < antes.primeira) antes.primeira = m.em;
          if (!antes.titulo && titulo) antes.titulo = titulo;
        } else {
          porUrl.set(url, { url, titulo, curso: slug ? (CURSO[slug] ?? slug) : null, primeira: m.em, vezes: 1 });
        }
      }
    });
  }
  return [...porUrl.values()].sort((a, b) => (a.primeira < b.primeira ? 1 : -1));
}

export type Anuncio = { url: string; plataforma: string; primeira: string };

/** Links de anúncio (Airbnb/Booking) que o aluno mandou na conversa. */
export function anunciosDoAluno(msgs: { em: string; texto: string }[]): Anuncio[] {
  const porUrl = new Map<string, Anuncio>();
  for (const m of msgs) {
    for (const bruto of (m.texto ?? "").match(URL_RE) ?? []) {
      let url = bruto.replace(/[.,;:!?]+$/, "");
      let plataforma: string | null = null;
      const quarto = url.match(/airbnb\.[a-z.]+\/(?:h\/[^/?#]+|rooms\/(?:plus\/)?(\d+))/i);
      if (quarto) {
        plataforma = "Airbnb";
        if (quarto[1]) url = `https://www.airbnb.com.br/rooms/${quarto[1]}`;
        else url = url.split("?")[0];
      } else if (/abnb\.me\//i.test(url)) {
        plataforma = "Airbnb";
      } else if (/airbnb\.[a-z.]+\/users\/show\//i.test(url)) {
        plataforma = "Airbnb (perfil)";
        url = url.split("?")[0];
      } else if (/booking\.com\/hotel\//i.test(url)) {
        plataforma = "Booking";
        url = url.split("?")[0];
      }
      if (!plataforma) continue;
      const antes = porUrl.get(url);
      if (!antes || m.em < antes.primeira) porUrl.set(url, { url, plataforma, primeira: m.em });
    }
  }
  return [...porUrl.values()].sort((a, b) => (a.primeira < b.primeira ? -1 : 1));
}

// Imóveis no perfil, mês a mês (Fernando, 18/12): medição mensal da página
// pública do anfitrião no Airbnb (robô foley-imoveis-mes, migração 0191).
export type ImoveisMes = {
  mes: string;
  plataforma: string;
  perfil_id: string | null;
  perfil_url: string | null;
  perfil_nome: string | null;
  origem: string | null;
  qtd: number | null;
  ids: string[];
  nota: number | null;
  avaliacoes: number | null;
  superhost: boolean | null;
  links_booking: string[];
  medido_em: string;
  erro: string | null;
};

export type ImoveisResumo = {
  contact_id: string;
  mes: string;
  qtd: number;
  mes_anterior: string | null;
  qtd_anterior: number | null;
};

/** Anúncios que entraram e saíram entre duas medições. */
export function mudancaAnuncios(antes: string[] | null | undefined, depois: string[]) {
  const a = new Set(antes ?? []);
  const d = new Set(depois);
  return { entraram: depois.filter((x) => !a.has(x)), sairam: [...a].filter((x) => !d.has(x)) };
}
