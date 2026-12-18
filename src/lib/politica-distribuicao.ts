import { unstable_cache } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { parseInvoices, type InvoicePatrocinio, type Patrocinio } from "@/lib/patrocinio";

// Política de distribuição: todo dia 10 o caixa livre é partido em duas fatias
// — uma vai pro cofre (reserva que cresce até a meta), o resto vai pros sócios.
//
// O "livre" é o menor saldo projetado do horizonte (mês corrente + seguinte)
// menos o colchão exigido, que é o maior entre o piso operacional e o cofre já
// acumulado. Contas em @/supabase/migrations/0021+0022; desde a 0133 a TMB
// entra pela média dos últimos 90 dias e conta vencida só sai quando paga.

export interface PoliticaDistribuicao {
  hoje: string;
  dataDistribuicao: string;
  horizonte: string;
  caixaHoje: number;
  caixaNaData: number;
  menorCaixaDoPeriodo: number;
  diaDoVale: string;
  pisoOperacional: number;
  cofreAntes: number;
  colchaoExigido: number;
  percentualReserva: number;
  disponivelTotal: number;
  vaiProCofre: number;
  aDistribuir: number;
  cofreDepois: number;
  metaValor: number;
  progressoMeta: number | null;
  /** Média diária do que a TMB pagou nos últimos 90 dias (entra na curva). */
  entradaTmbPorDia: number;
  /** Saídas programadas vencidas que ainda não apareceram no extrato. */
  saidasVencidas: number;
  /** Vendas novas projetadas por dia (ritmo de crédito × fator da política). */
  entradaNovaPorDia?: number;
  /** De onde sai o saldo do dia do vale (migração 0160). */
  composicao?: ComposicaoVale | null;
  /** Premissas da curva (migração 0193), pra Provisão desenhar a mesma conta. */
  projecao?: ProjecaoCaixa | null;
  /** Invoices de patrocínio em dólar em aberto e o câmbio do dia (0196). */
  patrocinio?: Patrocinio | null;
}

/** O que a política soma/desconta dia a dia além do contratado (0193). */
export interface ProjecaoCaixa {
  /** Venda nova por dia (ritmo de crédito da Eduzz × fator da política). */
  novaPorDia: number;
  /** Fração que cai em até 3 dias (Pix/boleto); o resto (cartão) cai depois de `novaLagDias`. */
  novaFracaoRapida: number;
  novaLagDias: number;
  /** TMB: saldo parado lá (entra hoje), previsão por dia e média depois do fim da previsão. */
  tmbParado: number;
  tmbPrevisao: { dia: string; valor: number }[];
  tmbPorDia: number;
  tmbCobreAte: string;
  /** Gasto do dia a dia (mediana mensal dos últimos 3 meses ÷ 30). */
  rotinaPorDia: number;
}

export function parseProjecao(j: unknown): ProjecaoCaixa | null {
  if (!j || typeof j !== "object") return null;
  const c = j as Record<string, unknown>;
  const n = (k: string) => Number(c[k] ?? 0);
  return {
    novaPorDia: n("nova_por_dia"),
    novaFracaoRapida: n("nova_fracao_rapida"),
    novaLagDias: n("nova_lag_dias"),
    tmbParado: n("tmb_parado"),
    tmbPrevisao: Array.isArray(c.tmb_previsao)
      ? (c.tmb_previsao as { dia: string; valor: number }[]).map((x) => ({
          dia: String(x.dia),
          valor: Number(x.valor),
        }))
      : [],
    tmbPorDia: n("tmb_por_dia"),
    tmbCobreAte: String(c.tmb_cobre_ate ?? ""),
    rotinaPorDia: n("rotina_por_dia"),
  };
}

export interface ComposicaoVale {
  dia: string;
  dias: number;
  caixaHoje: number;
  /** Vendido/cobrado e ainda não creditado (Eduzz + Asaas), até o vale. Sem o patrocínio. */
  entradasContratadas: number;
  /** Parte disso que são parcelas do Asaas (0194). */
  entradasAsaas: number;
  /** Patrocínio em dólar já faturado que cai até o vale, no câmbio do dia (0196). */
  entradasPatrocinio: number;
  /** As invoices que compõem essa linha. */
  patrocinioInvoices: InvoicePatrocinio[];
  /** Vendas que ainda não aconteceram, pela premissa da política. */
  vendasNovas: number;
  /** Fração da venda nova que cai em até 3 dias (Pix/boleto) e prazo do resto (0193). */
  novaFracaoRapida: number;
  novaLagDias: number;
  tmb: number;
  /** Partes da TMB (migração 0170): saldo parado lá e previsão do retrato que
   *  o Foley manda do painel da TMB; média dos saques depois do fim da previsão. */
  tmbSaldo: number;
  tmbPrevisao: number;
  tmbMedia: number;
  /** Quando o Foley mandou o retrato da TMB (null = sem retrato de até 36 h). */
  tmbRetratoEm: string | null;
  /** Gasto do dia a dia (mediana dos últimos 3 meses). */
  rotina: number;
  /** Contas cadastradas na provisão (Meta, Simples, boletos). */
  saidasProvisao: number;
  /** Contas que a prévia do mês que vem acrescenta. */
  saidasExtras: number;
  saldo: number;
  /** O que a Eduzz liberou por dia nos últimos 60 dias (100%). */
  ritmoCreditoDia: number;
  fatorReceitaNova: number;
}

export function parseComposicao(j: unknown): ComposicaoVale | null {
  if (!j || typeof j !== "object") return null;
  const c = j as Record<string, unknown>;
  const n = (k: string) => Number(c[k] ?? 0);
  return {
    dia: String(c.dia ?? ""),
    dias: n("dias"),
    caixaHoje: n("caixa_hoje"),
    entradasContratadas: n("entradas_contratadas"),
    entradasAsaas: n("entradas_asaas"),
    entradasPatrocinio: n("entradas_patrocinio"),
    patrocinioInvoices: parseInvoices(c.patrocinio_invoices),
    vendasNovas: n("vendas_novas"),
    novaFracaoRapida: n("nova_fracao_rapida"),
    novaLagDias: n("nova_lag_dias"),
    tmb: n("tmb"),
    tmbSaldo: n("tmb_saldo"),
    tmbPrevisao: n("tmb_previsao"),
    tmbMedia: n("tmb_media"),
    tmbRetratoEm: c.tmb_retrato_em ? String(c.tmb_retrato_em) : null,
    rotina: n("rotina"),
    saidasProvisao: n("saidas_provisao"),
    saidasExtras: n("saidas_extras"),
    saldo: n("saldo"),
    ritmoCreditoDia: n("ritmo_credito_dia"),
    fatorReceitaNova: n("fator_receita_nova"),
  };
}

interface RpcShape {
  hoje: string;
  data_distribuicao: string;
  horizonte: string;
  caixa_hoje: number;
  caixa_na_data: number;
  menor_caixa_do_periodo: number;
  dia_do_vale: string;
  piso_operacional: number;
  cofre_antes: number;
  colchao_exigido: number;
  percentual_reserva: number;
  disponivel_total: number;
  vai_pro_cofre: number;
  a_distribuir: number;
  cofre_depois: number;
  meta_valor: number;
  progresso_meta: number | null;
  entrada_tmb_por_dia?: number;
  saidas_vencidas?: number;
}

/** Próxima data de distribuição: o dia `dia` deste mês, ou do mês que vem se já passou. */
export function proximaDistribuicao(hoje: string, dia = 10): string {
  const [y, m, d] = hoje.split("-").map(Number);
  const alvo = d <= dia ? new Date(Date.UTC(y, m - 1, dia)) : new Date(Date.UTC(y, m, dia));
  return alvo.toISOString().slice(0, 10);
}

// Mesma história da provisão: a RPC chama provisao_caixa() por dentro, então
// sem cache a página pagava a varredura duas vezes.
const getPoliticaCached = unstable_cache(
  fetchPolitica,
  ["politica-distribuicao-v1"],
  { revalidate: 300, tags: ["provisao"] }
);

export async function getPoliticaDistribuicao(
  data?: string
): Promise<PoliticaDistribuicao | null> {
  return getPoliticaCached(data);
}

async function fetchPolitica(data?: string): Promise<PoliticaDistribuicao | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  try {
    const { data: raw, error } = await admin.rpc("politica_distribuicao", {
      p_data: data ?? undefined,
    });
    if (error || !raw) return null;
    const r = raw as RpcShape;
    return {
      hoje: r.hoje,
      dataDistribuicao: r.data_distribuicao,
      horizonte: r.horizonte,
      caixaHoje: r.caixa_hoje ?? 0,
      caixaNaData: r.caixa_na_data ?? 0,
      menorCaixaDoPeriodo: r.menor_caixa_do_periodo ?? 0,
      diaDoVale: r.dia_do_vale,
      pisoOperacional: r.piso_operacional ?? 0,
      cofreAntes: r.cofre_antes ?? 0,
      colchaoExigido: r.colchao_exigido ?? 0,
      percentualReserva: r.percentual_reserva ?? 0,
      disponivelTotal: r.disponivel_total ?? 0,
      vaiProCofre: r.vai_pro_cofre ?? 0,
      aDistribuir: r.a_distribuir ?? 0,
      cofreDepois: r.cofre_depois ?? 0,
      metaValor: r.meta_valor ?? 0,
      progressoMeta: r.progresso_meta,
      entradaTmbPorDia: r.entrada_tmb_por_dia ?? 0,
      saidasVencidas: r.saidas_vencidas ?? 0,
    };
  } catch {
    return null;
  }
}
