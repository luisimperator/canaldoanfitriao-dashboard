// Modelo de dados do dashboard do Canal do Anfitrião.
// Espelha as tabelas em supabase/migrations/0001_schema.sql.

export type LeadSource = "meta_ads" | "google_ads" | "organico" | "outro";

// Funil do CRM no Unnichat: frio -> lista de espera -> quente -> convertido/perdido
export type LeadStatus =
  | "frio"
  | "lista_espera"
  | "quente"
  | "convertido"
  | "perdido";

export interface Seller {
  id: string;
  name: string;
  isActive: boolean;
}

export interface Lead {
  id: string;
  createdAt: string; // ISO date (YYYY-MM-DD)
  source: LeadSource;
  status: LeadStatus;
  sellerId: string | null;
  /** etapa atual no pipeline do CRM (Unnichat) */
  pipelineStage?: string | null;
  name?: string | null;
  phone?: string | null;
  /** campos adicionais vindos do Unnichat (produto, atendente etc.) */
  extra?: Record<string, unknown> | null;
  /**
   * origem do lead (utm_* + vidorigem) gravada no Mailchimp pela landing page;
   * sem ela, a UTM da compra da imersão do mesmo e-mail/telefone
   */
  utm?: LeadUtm | null;
  /**
   * entrou só pelo WhatsApp: contato do Unnichat que nunca passou pelo
   * formulário (sem cadastro no Mailchimp), então não tem como trazer UTM
   */
  soWhatsapp?: boolean;
  /**
   * quando o lead virou MQL = momento em que recebeu uma das tags lead-a5e /
   * lead-gigantes / lead-quente / lead-muito-quente / lead-frio (histórico do CRM)
   */
  mqlAt?: string | null;
  /**
   * o e-mail ou o telefone já tinha aparecido na base antes do dia em que o
   * lead entrou (lead antigo, compra Eduzz/TMB, imersão, grupo...) ou a linha é
   * um contato repetido de quem já é lead (leads.merged_into). undefined = pessoa nova.
   */
  jaConhecido?: boolean;
}

export interface LeadUtm {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  content?: string | null;
  term?: string | null;
  /** id ou nome do vídeo/podcast que trouxe o lead */
  vidorigem?: string | null;
}

export interface SaleUtm {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  content?: string | null;
  term?: string | null;
}

export interface Sale {
  id: string;
  saleDate: string; // ISO date
  amount: number; // BRL
  sellerId: string;
  product: string;
  status: "paga" | "reembolsada";
  utm?: SaleUtm | null;
}

export interface AdSpend {
  date: string; // ISO date
  platform: "meta_ads" | "google_ads";
  amount: number; // BRL
}

export type FinDirection = "in" | "out";

export interface FinCategory {
  id: string;
  groupName: "Receitas" | "Despesas";
  name: string;
}

export interface FinTransaction {
  id: string;
  transactionDate: string; // ISO date
  amount: number; // sempre positivo; direção em `direction`
  direction: FinDirection;
  description: string;
  counterparty: string | null;
  categoryId: string | null;
}

export interface DashboardData {
  sellers: Seller[];
  /** uma linha por pessoa (sem as duplicatas fundidas pelo telefone) */
  leads: Lead[];
  /**
   * contatos repetidos (leads.merged_into): não são pessoa nova, só entram no
   * gráfico de Leads como reentrada, com as tags da pessoa
   */
  leadsFundidos?: Lead[];
  sales: Sale[];
  adSpend: AdSpend[];
  finCategories: FinCategory[];
  finTransactions: FinTransaction[];
  /** true quando os dados vêm do gerador de demonstração (sem Supabase configurado) */
  isDemo: boolean;
}
