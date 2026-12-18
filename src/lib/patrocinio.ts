// Patrocínio em dólar (PriceLabs, Guesty): invoice já enviada que ainda não
// caiu no Inter. O dinheiro vai pra conta global e só aparece no extrato
// quando é convertido ("Resgate — Global Account"); a RPC
// patrocinio_a_receber() (migração 0195) põe cada invoice na data prevista
// (envio + prazo, ou a data que o cliente informou, no dia útil) e no câmbio
// do dia (PTAX de venda − deságio real da última conversão). A política de
// distribuição soma a mesma lista (0196).
//
// Só tipos, parsers e formatação (vale no cliente); a leitura completa da tela
// de cadastro fica em @/lib/patrocinio-server.

export interface InvoicePatrocinio {
  id: number;
  cliente: string;
  invoice: string;
  valorUsd: number;
  dataEnvio: string;
  prazoDias: number | null;
  dataInformada: string | null;
  /** Envio + prazo (ou a data informada), passada pro dia útil. */
  dataPrevista: string;
  /** Dia em que entra na conta: a prevista, ou amanhã se já venceu e não caiu. */
  dia: string;
  cambio: number;
  valorBrl: number;
  /** Quanto o resgate da conta global já cobriu (baixa automática). */
  abatido: number;
  /** O que ainda conta na provisão (0 quando o resgate cobriu 90% ou mais). */
  aReceber: number;
}

export interface Patrocinio {
  cambio: number;
  ptax: number | null;
  ptaxDia: string | null;
  fator: number | null;
  desagioPct: number | null;
  refInvoice: string | null;
  refRecebidoEm: string | null;
  refRecebidoBrl: number | null;
  refValorUsd: number | null;
  refPtax: number | null;
  total: number;
  invoices: InvoicePatrocinio[];
}

export interface PatrocinioRecebido {
  id: number;
  cliente: string;
  invoice: string;
  valorUsd: number;
  dataEnvio: string;
  recebidoEm: string | null;
  recebidoBrl: number | null;
}

export interface PatrocinioCompleto extends Patrocinio {
  /** Últimas conversões da conta global no extrato do Inter. */
  resgates: { dia: string; valor: number }[];
  recebidas: PatrocinioRecebido[];
}

export type Obj = Record<string, unknown>;

export const numOuNull = (v: unknown) => (v == null ? null : Number(v));
export const strOuNull = (v: unknown) => (v == null ? null : String(v));

export function parseInvoices(j: unknown): InvoicePatrocinio[] {
  if (!Array.isArray(j)) return [];
  return (j as Obj[]).map((i) => ({
    id: Number(i.id),
    cliente: String(i.cliente ?? ""),
    invoice: String(i.invoice ?? ""),
    valorUsd: Number(i.valor_usd ?? 0),
    dataEnvio: String(i.data_envio ?? ""),
    prazoDias: numOuNull(i.prazo_dias),
    dataInformada: strOuNull(i.data_informada),
    dataPrevista: String(i.data_prevista ?? ""),
    dia: String(i.dia ?? i.data_prevista ?? ""),
    cambio: Number(i.cambio ?? 0),
    valorBrl: Number(i.valor_brl ?? 0),
    abatido: Number(i.abatido ?? 0),
    aReceber: Number(i.a_receber ?? 0),
  }));
}

export function parsePatrocinio(j: unknown): Patrocinio | null {
  if (!j || typeof j !== "object") return null;
  const c = j as Obj;
  return {
    cambio: Number(c.cambio ?? 0),
    ptax: numOuNull(c.ptax),
    ptaxDia: strOuNull(c.ptax_dia),
    fator: numOuNull(c.fator),
    desagioPct: numOuNull(c.desagio_pct),
    refInvoice: strOuNull(c.ref_invoice),
    refRecebidoEm: strOuNull(c.ref_recebido_em),
    refRecebidoBrl: numOuNull(c.ref_recebido_brl),
    refValorUsd: numOuNull(c.ref_valor_usd),
    refPtax: numOuNull(c.ref_ptax),
    total: Number(c.total ?? 0),
    invoices: parseInvoices(c.invoices),
  };
}

/** US$ 6.600 */
export function usd(v: number): string {
  return `US$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`;
}

/** 5,6523 */
export function cambioFmt(v: number | null | undefined): string {
  return v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
}
