// Abas do dashboard e checagem de permissão por aba.
// É a fonte única da lista de abas (usada pelo menu, pelo porteiro e pela
// tela de Usuários).

export interface TabDef {
  href: string;
  label: string;
  icon: string;
  /** Seção do menu (cabeçalho do grupo na barra lateral). */
  section?: string;
}

export const TABS: TabDef[] = [
  { href: "/", label: "Visão geral", icon: "◉", section: "Painel" },
  { href: "/gargalo", label: "Gargalo", icon: "⚑", section: "Painel" },
  { href: "/mapa", label: "Mapa dos alunos", icon: "◎", section: "Painel" },
  { href: "/movimentacao-grupos", label: "Movimentação Grupos", icon: "▥", section: "Painel" },
  { href: "/internos/assinaturas", label: "Assinaturas", icon: "✦", section: "Painel" },
  { href: "/visao-time", label: "Visão do time", icon: "◉", section: "Comercial" },
  { href: "/funil", label: "Funil de vendas", icon: "▼", section: "Comercial" },
  { href: "/calls", label: "Painel Calls", icon: "☎", section: "Comercial" },
  { href: "/crm", label: "CRM", icon: "▦", section: "Comercial" },
  { href: "/atendimento", label: "Funil CRM", icon: "◷", section: "Comercial" },
  { href: "/conversas", label: "Conversas", icon: "💬", section: "Comercial" },
  { href: "/whatsapp-teo", label: "WhatsApp do Téo", icon: "🟢", section: "Comercial" },
  { href: "/whatsapp-max", label: "WhatsApp do Max", icon: "🤖", section: "Comercial" },
  { href: "/vendas", label: "Vendas & time", icon: "▲", section: "Comercial" },
  { href: "/entrega-tmb", label: "Entrega TMB", icon: "📦", section: "Comercial" },
  { href: "/entrega-asaas", label: "Entrega Asaas", icon: "📦", section: "Comercial" },
  { href: "/origem", label: "Origem dos leads", icon: "◆", section: "Aquisição" },
  { href: "/links", label: "Links & QR", icon: "🔗", section: "Aquisição" },
  { href: "/cac", label: "CAC / ROAS", icon: "↗", section: "Aquisição" },
  { href: "/lancamento-pago", label: "Imersão A5E", icon: "🎟", section: "Lançamento pago" },
  { href: "/ltv", label: "LTV & recompra", icon: "∞", section: "Comercial" },
  { href: "/suporte", label: "Tickets", icon: "🛟", section: "Suporte" },
  { href: "/suporte/inbox", label: "WhatsApp", icon: "💬", section: "Suporte" },
  { href: "/suporte/simulador", label: "Cérebro da IA", icon: "🧠", section: "Suporte" },
  { href: "/suporte/treinamento", label: "Treinamento da IA", icon: "📚", section: "Suporte" },
  { href: "/financeiro", label: "Financeiro", icon: "$", section: "Financeiro" },
  { href: "/financeiro/extrato", label: "Extrato do banco", icon: "🏦", section: "Financeiro" },
  { href: "/financeiro/provisao", label: "Provisão de caixa", icon: "💧", section: "Financeiro" },
  { href: "/custos/trafego", label: "Tráfego da Meta", icon: "📣", section: "Financeiro" },
  { href: "/custos/whatsapp", label: "Custo do WhatsApp", icon: "✉", section: "Financeiro" },
  { href: "/integracoes", label: "Integrações", icon: "⚙", section: "Configurações" },
];

export const ADMIN_TAB: TabDef = {
  href: "/usuarios",
  label: "Usuários",
  icon: "◐",
  section: "Configurações",
};

// Fichas do formulário público /diagnostico (leads pra call): só gestor
// (app_access.is_admin), igual Usuários. Não entra em TABS, então não dá pra
// liberar pra não-gestor na tela de Usuários. O banco também trava (RLS).
export const DIAG_TAB: TabDef = {
  href: "/fichas-diagnostico",
  label: "Fichas de diagnóstico",
  icon: "📋",
  section: "Comercial",
};

// Aplicações da Mentoria Alfaiate (formulário público /aplicacao, Fernando
// 07/12): só gestor, igual às fichas de diagnóstico. O banco também trava (RLS).
export const APLIC_TAB: TabDef = {
  href: "/aplicacoes-mentoria",
  label: "Aplicações da mentoria",
  icon: "✍",
  section: "Comercial",
};

// Alunos (Gusta, 18/12): lista e ficha de cada aluno com o que o Max coletou
// (dados, números do mês, anúncios, aulas indicadas) e as compras. Só gestor;
// o banco também trava (funções alunos_lista/alunos_ficha checam o gestor).
export const ALUNOS_TAB: TabDef = {
  href: "/alunos",
  label: "Alunos",
  icon: "☺",
  section: "Painel",
};

/** Abas só de gestor (admin). */
export const ADMIN_ONLY_TABS: TabDef[] = [ALUNOS_TAB, DIAG_TAB, APLIC_TAB, ADMIN_TAB];

export const ALL_TAB_HREFS = TABS.map((t) => t.href);

export interface Access {
  email: string | null;
  isAdmin: boolean;
  tabs: string[];
  authed: boolean;
}

// Qual aba "dona" de um pathname? "/" só casa exato; as demais casam o prefixo
// (ex.: /conversas e /conversas/123 pertencem à aba /conversas).
export function tabForPath(pathname: string): string | null {
  if (pathname === "/") return "/";
  for (const t of TABS) {
    if (t.href !== "/" && (pathname === t.href || pathname.startsWith(t.href + "/"))) {
      return t.href;
    }
  }
  for (const t of ADMIN_ONLY_TABS) {
    if (pathname === t.href || pathname.startsWith(t.href + "/")) return t.href;
  }
  return null;
}

// O usuário pode acessar esse pathname?
export function canAccess(pathname: string, access: Pick<Access, "isAdmin" | "tabs">): boolean {
  const tab = tabForPath(pathname);
  if (tab === null) return true; // rota não mapeada (não é aba) — não bloqueia aqui
  if (ADMIN_ONLY_TABS.some((t) => t.href === tab)) return access.isAdmin;
  if (access.isAdmin) return true;
  return access.tabs.includes(tab);
}
