import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  numOuNull,
  parsePatrocinio,
  strOuNull,
  type Obj,
  type PatrocinioCompleto,
} from "@/lib/patrocinio";

/** Tudo pra tela de cadastro: sem cache, é a tela onde se dá baixa. */
export async function getPatrocinioCompleto(): Promise<PatrocinioCompleto | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin.rpc("patrocinio_a_receber");
  if (error || !data) return null;
  const base = parsePatrocinio(data);
  if (!base) return null;
  const c = data as Obj;
  return {
    ...base,
    resgates: Array.isArray(c.resgates)
      ? (c.resgates as Obj[]).map((r) => ({ dia: String(r.dia), valor: Number(r.valor) }))
      : [],
    recebidas: Array.isArray(c.recebidas)
      ? (c.recebidas as Obj[]).map((r) => ({
          id: Number(r.id),
          cliente: String(r.cliente ?? ""),
          invoice: String(r.invoice ?? ""),
          valorUsd: Number(r.valor_usd ?? 0),
          dataEnvio: String(r.data_envio ?? ""),
          recebidoEm: strOuNull(r.recebido_em),
          recebidoBrl: numOuNull(r.recebido_brl),
        }))
      : [],
  };
}
