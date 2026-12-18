import { unstable_cache } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { parseComposicao, parseProjecao, type PoliticaDistribuicao } from "@/lib/politica-distribuicao";
import { parsePatrocinio } from "@/lib/patrocinio";

// Distribuição dos sócios: o valor fica VIVO (recalculando com o caixa real)
// até o dia útil anterior à transferência, quando crava. Depois de cravado é
// esse número que vai pro Pix — e quando o Pix sai, o extrato dá baixa
// sozinho (transferência pro Rômulo/Luis Fernando em ±5 dias da data).
//
// Contas no banco: distribuicao_status() / distribuicao_fechar()
// (migração 0021_distribuicao_socios).

export interface SocioDistribuicao {
  id: number;
  nome: string;
  destino: string | null;
  percentual: number;
  valor: number;
  /** Quanto já saiu pra esse sócio na janela da distribuição (0 se nada). */
  pago: number;
  pagoEm: string | null;
}

export interface DistribuicaoStatus {
  hoje: string;
  competencia: string;
  dataDistribuicao: string;
  /** Dia útil anterior à transferência: até aqui o valor ainda muda. */
  dataFechamento: string;
  fechado: boolean;
  fechadoEm: string | null;
  fechadoPor: string | null;
  podeFechar: boolean;
  /** O que vale hoje: cravado se já fechou, senão o vivo. */
  valor: number;
  /** Recalculado agora, mesmo depois de cravado (pra comparar). Já redondo. */
  valorVivo: number;
  /** Antes de arredondar — a conta cheia do caixa livre. */
  valorBruto: number;
  /** Passo do arredondamento (R$ 1.000 por padrão). */
  arredondamento: number;
  /** Troco do arredondamento pra baixo: fica na conta e entra no bolo seguinte. */
  sobraArredondamento: number;
  socios: SocioDistribuicao[];
  realizado: {
    total: number;
    primeiraData: string | null;
    ultimaData: string | null;
    lancamentos: { dia: string; valor: number; quem: string }[];
  };
  politica: PoliticaDistribuicao | null;
}

interface RpcSocio {
  id: number;
  nome: string;
  destino: string | null;
  percentual: number;
  valor: number;
  pago: number;
  pago_em: string | null;
}

interface RpcShape {
  hoje: string;
  competencia: string;
  data_distribuicao: string;
  data_fechamento: string;
  fechado: boolean;
  fechado_em: string | null;
  fechado_por: string | null;
  pode_fechar: boolean;
  valor: number;
  valor_vivo: number;
  valor_bruto: number;
  arredondamento: number;
  sobra_arredondamento: number;
  socios: RpcSocio[] | null;
  realizado: {
    total: number;
    primeira_data: string | null;
    ultima_data: string | null;
    lancamentos: { dia: string; valor: number; quem: string }[] | null;
  } | null;
  politica: Record<string, unknown> | null;
}

// A RPC chama provisao_caixa() por dentro (varredura de ~2,3s). TTL curto de
// propósito: é dinheiro na tela e mudança de parâmetro (piso, %) tem que
// aparecer rápido. A chave leva versão — bumpar invalida na hora do deploy.
const getDistribuicaoCached = unstable_cache(fetchDistribuicao, ["distribuicao-v5"], {
  revalidate: 60,
  tags: ["provisao"],
});

export async function getDistribuicao(): Promise<DistribuicaoStatus | null> {
  return getDistribuicaoCached();
}

function parsePolitica(j: Record<string, unknown> | null): PoliticaDistribuicao | null {
  if (!j) return null;
  const n = (k: string) => Number(j[k] ?? 0);
  return {
    hoje: String(j.hoje ?? ""),
    dataDistribuicao: String(j.data_distribuicao ?? ""),
    horizonte: String(j.horizonte ?? ""),
    caixaHoje: n("caixa_hoje"),
    caixaNaData: n("caixa_na_data"),
    menorCaixaDoPeriodo: n("menor_caixa_do_periodo"),
    diaDoVale: String(j.dia_do_vale ?? ""),
    pisoOperacional: n("piso_operacional"),
    cofreAntes: n("cofre_antes"),
    colchaoExigido: n("colchao_exigido"),
    percentualReserva: n("percentual_reserva"),
    disponivelTotal: n("disponivel_total"),
    vaiProCofre: n("vai_pro_cofre"),
    aDistribuir: n("a_distribuir"),
    cofreDepois: n("cofre_depois"),
    metaValor: n("meta_valor"),
    progressoMeta: j.progresso_meta == null ? null : Number(j.progresso_meta),
    entradaTmbPorDia: n("entrada_tmb_por_dia"),
    saidasVencidas: n("saidas_vencidas"),
    entradaNovaPorDia: n("entrada_nova_por_dia"),
    composicao: parseComposicao(j.composicao),
    projecao: parseProjecao(j.projecao),
    patrocinio: parsePatrocinio(j.patrocinio),
  };
}

async function fetchDistribuicao(): Promise<DistribuicaoStatus | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  try {
    const { data, error } = await admin.rpc("distribuicao_status");
    if (error || !data) return null;
    const r = data as RpcShape;
    return {
      hoje: r.hoje,
      competencia: r.competencia,
      dataDistribuicao: r.data_distribuicao,
      dataFechamento: r.data_fechamento,
      fechado: Boolean(r.fechado),
      fechadoEm: r.fechado_em,
      fechadoPor: r.fechado_por,
      podeFechar: Boolean(r.pode_fechar),
      valor: r.valor ?? 0,
      valorVivo: r.valor_vivo ?? 0,
      valorBruto: r.valor_bruto ?? 0,
      arredondamento: r.arredondamento ?? 0,
      sobraArredondamento: r.sobra_arredondamento ?? 0,
      socios: (r.socios ?? []).map((s) => ({
        id: s.id,
        nome: s.nome,
        destino: s.destino,
        percentual: Number(s.percentual),
        valor: Number(s.valor),
        pago: Number(s.pago ?? 0),
        pagoEm: s.pago_em,
      })),
      realizado: {
        total: r.realizado?.total ?? 0,
        primeiraData: r.realizado?.primeira_data ?? null,
        ultimaData: r.realizado?.ultima_data ?? null,
        lancamentos: r.realizado?.lancamentos ?? [],
      },
      politica: parsePolitica(r.politica),
    };
  } catch {
    return null;
  }
}

/** Já saiu dinheiro pros sócios nesta janela? Então a distribuição foi paga. */
export function foiPaga(d: DistribuicaoStatus): boolean {
  return d.realizado.total > 0;
}

// ── Prévia do mês que vem ────────────────────────────────────────────────
// Mesma conta da distribuição, na data do mês seguinte, com o que ainda não
// está na provisão: a distribuição deste mês (como saída), a fatura da Meta
// dos ciclos sem linha e o Simples dos meses sem linha (estimados). RPC
// distribuicao_proxima() (migração 0159).

export interface SaidaExtraProjecao {
  dia: string;
  valor: number;
  tipo: "distribuicao" | "meta" | "simples" | string;
  descricao: string;
}

export interface DistribuicaoProxima {
  status: DistribuicaoStatus;
  extras: SaidaExtraProjecao[];
  /** Fatia do cofre da distribuição deste mês, já somada ao cofre da prévia. */
  cofreExtra: number;
}

interface RpcProxima {
  hoje: string;
  competencia: string;
  data_distribuicao: string;
  data_fechamento: string;
  valor: number;
  valor_bruto: number;
  arredondamento: number;
  sobra_arredondamento: number;
  socios: Omit<RpcSocio, "pago" | "pago_em">[] | null;
  extras: SaidaExtraProjecao[] | null;
  cofre_extra: number;
  politica: Record<string, unknown> | null;
}

const getDistribuicaoProximaCached = unstable_cache(fetchDistribuicaoProxima, ["distribuicao-proxima-v4"], {
  revalidate: 60,
  tags: ["provisao"],
});

export async function getDistribuicaoProxima(): Promise<DistribuicaoProxima | null> {
  return getDistribuicaoProximaCached();
}

async function fetchDistribuicaoProxima(): Promise<DistribuicaoProxima | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  try {
    const { data, error } = await admin.rpc("distribuicao_proxima");
    if (error || !data) return null;
    const r = data as RpcProxima;
    const valor = Number(r.valor ?? 0);
    return {
      status: {
        hoje: r.hoje,
        competencia: r.competencia,
        dataDistribuicao: r.data_distribuicao,
        dataFechamento: r.data_fechamento,
        fechado: false,
        fechadoEm: null,
        fechadoPor: null,
        podeFechar: false,
        valor,
        valorVivo: valor,
        valorBruto: Number(r.valor_bruto ?? 0),
        arredondamento: Number(r.arredondamento ?? 0),
        sobraArredondamento: Number(r.sobra_arredondamento ?? 0),
        socios: (r.socios ?? []).map((s) => ({
          id: s.id,
          nome: s.nome,
          destino: s.destino,
          percentual: Number(s.percentual),
          valor: Number(s.valor),
          pago: 0,
          pagoEm: null,
        })),
        realizado: { total: 0, primeiraData: null, ultimaData: null, lancamentos: [] },
        politica: parsePolitica(r.politica),
      },
      extras: (r.extras ?? []).map((e) => ({ ...e, valor: Number(e.valor) })),
      cofreExtra: Number(r.cofre_extra ?? 0),
    };
  } catch {
    return null;
  }
}
