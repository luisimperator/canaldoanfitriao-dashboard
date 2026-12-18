import { unstable_cache } from "next/cache";
import { fetchAsaasBalance, getAsaasConfig } from "@/lib/integrations/asaas";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import type { ProvisaoDia } from "@/lib/provisao-caixa";

// Asaas na Provisão de caixa, no mesmo shape da Eduzz:
// - saldo: já liquidado na conta (entra no "Disponível agora"), lido ao vivo
// - pagoPorDia / vencerPorDia: RPC asaas_a_receber() (migração 0194), a MESMA
//   lista que a política de distribuição soma. Antes a página lia as
//   cobranças ao vivo na API, só 60 dias pra frente, e a distribuição não
//   contava nenhuma — as parcelas mensais "não apareciam no painel"
//   (Fernando, 18/12). Cartão confirmado: data de crédito do Asaas; parcela
//   em aberto: Pix no vencimento, boleto no dia seguinte, cartão +30.
// Sem ASAAS_API_KEY, o saldo fica zerado e as parcelas seguem vindo do banco.

export interface ProvisaoAsaas {
  ok: boolean;
  erro?: string;
  saldo: number;
  pagoPorDia: ProvisaoDia[];
  vencerPorDia: ProvisaoDia[];
}

interface AReceberRpc {
  pago_por_dia?: ProvisaoDia[];
  a_vencer_por_dia?: ProvisaoDia[];
}

function normaliza(dias: ProvisaoDia[] | undefined): ProvisaoDia[] {
  return (dias ?? []).map((d) => ({
    dia: String(d.dia),
    valor: Number(d.valor) || 0,
    cobrancas: Number(d.cobrancas) || 0,
    items: (d.items ?? []).map((i) => ({ ...i, valor: Number(i.valor) || 0 })),
  }));
}

// Saldo (API) + parcelas (banco) por render: cacheados junto com o resto da
// provisão.
const getProvisaoAsaasCached = unstable_cache(fetchProvisaoAsaas, ["provisao-asaas-v2"], {
  revalidate: 300,
  tags: ["provisao"],
});

export async function getProvisaoAsaas(hoje: string): Promise<ProvisaoAsaas> {
  return getProvisaoAsaasCached(hoje);
}

// `hoje` só entra na chave do cache: a RPC calcula o dia em Brasília.
async function fetchProvisaoAsaas(hoje: string): Promise<ProvisaoAsaas> {
  void hoje;
  const cfg = getAsaasConfig();
  const admin = getSupabaseAdmin();
  try {
    const [saldo, rec] = await Promise.all([
      cfg ? fetchAsaasBalance(cfg) : Promise.resolve(0),
      admin
        ? admin.rpc("asaas_a_receber").then(({ data, error }) => {
            if (error) throw new Error(error.message);
            return (data ?? {}) as AReceberRpc;
          })
        : Promise.resolve({} as AReceberRpc),
    ]);
    return {
      ok: true,
      saldo,
      pagoPorDia: normaliza(rec.pago_por_dia),
      vencerPorDia: normaliza(rec.a_vencer_por_dia),
    };
  } catch (e) {
    return { ok: false, erro: (e as Error).message, saldo: 0, pagoPorDia: [], vencerPorDia: [] };
  }
}

/** Funde duas listas de dias (soma valores/cobranças e concatena itens). */
export function fundeDias(a: ProvisaoDia[], b: ProvisaoDia[]): ProvisaoDia[] {
  const porDia = new Map<string, ProvisaoDia>();
  for (const d of [...a, ...b]) {
    const atual = porDia.get(d.dia);
    if (!atual) {
      porDia.set(d.dia, { ...d, items: [...d.items] });
    } else {
      atual.valor += d.valor;
      atual.cobrancas += d.cobrancas;
      atual.items = [...atual.items, ...d.items].sort((x, y) => y.valor - x.valor);
    }
  }
  return [...porDia.values()].sort((x, y) => x.dia.localeCompare(y.dia));
}
