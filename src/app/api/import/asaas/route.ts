import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  fetchAsaasBalance,
  fetchAsaasCustomers,
  fetchAsaasPaymentsByCreation,
  fetchAsaasPaymentsByDue,
  getAsaasConfig,
  type AsaasPaymentFull,
} from "@/lib/integrations/asaas";
import { registrarSaldoAsaas } from "@/lib/asaas-saldo";
import { notificarVenda } from "@/lib/push";

// Sync do Asaas → banco, e casamento com a venda de origem na Eduzz.
//
// A chave do Asaas fica só na Vercel (ASAAS_API_KEY) — quem fala com eles é o
// app. Esta rota é chamada pelo cron do Supabase com ?key=, comparada com o
// segredo asaas_sync_key do Vault (mesmo padrão do sync do Inter).
//
// GET /api/import/asaas?key=...&dias=120

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  }

  const { data: esperado } = await admin.rpc("asaas_sync_key");
  const key = req.nextUrl.searchParams.get("key");
  if (!esperado || key !== esperado) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const cfg = getAsaasConfig();
  if (!cfg) {
    return NextResponse.json({ error: "ASAAS_API_KEY não configurada." }, { status: 503 });
  }

  const dias = Math.min(Number(req.nextUrl.searchParams.get("dias") ?? 120) || 120, 730);
  const ate = new Date().toISOString().slice(0, 10);
  const de = new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);

  try {
    // O saldo vem junto: é a única batida de hora em hora que fala com o
    // Asaas, e a política de distribuição (SQL) depende desse retrato pra
    // contar o dinheiro que ainda está parado lá. Ver 0044.
    // Parcelas por vencimento (45 dias atrás até ~13 meses pra frente): as
    // que faltam de parcelamento criado antes da janela por criação ficavam
    // com o status congelado, e a distribuição soma as que ainda vão cair
    // (0194). Falhou? Segue só com a leitura por criação.
    const [clientes, cobrancas, saldo, porVencimento] = await Promise.all([
      fetchAsaasCustomers(cfg),
      fetchAsaasPaymentsByCreation(cfg, de, ate),
      fetchAsaasBalance(cfg).catch(() => null),
      fetchAsaasPaymentsByDue(cfg, somaDias(ate, -45), somaDias(ate, 400)).catch(
        () => [] as AsaasPaymentFull[]
      ),
    ]);
    if (saldo != null) await registrarSaldoAsaas(saldo, "sync");

    if (clientes.length > 0) {
      const { error } = await admin.from("asaas_clientes").upsert(
        clientes.map((c) => ({
          id: c.id,
          nome: c.name ?? null,
          email: c.email ?? null,
          documento: c.cpfCnpj ?? null,
          celular: c.mobilePhone ?? null,
          raw: c,
          synced_at: new Date().toISOString(),
        })),
        { onConflict: "id" }
      );
      if (error) throw new Error(`clientes: ${error.message}`);
    }

    if (cobrancas.length > 0) {
      const { error } = await admin
        .from("asaas_cobrancas")
        .upsert(cobrancas.map(linhaCobranca), { onConflict: "id" });
      if (error) throw new Error(`cobranças: ${error.message}`);
    }

    // Da leitura por vencimento, só ATUALIZA o que já está no banco: cobrança
    // nova entra pela leitura por criação. Inserir aqui uma parcela solta de
    // parcelamento antigo faria o casamento de vendas abaixo ver o
    // parcelamento pela metade (âncora errada, venda e aviso repetidos).
    // Erro aqui não derruba o sync: a parcela não atualizada fica velha e a
    // distribuição deixa de contá-la depois de 26 h (asaas_a_receber).
    const atualizadas = await atualizarParcelasExistentes(
      admin,
      porVencimento.filter((p) => !cobrancas.some((c) => c.id === p.id))
    ).catch((e: unknown) => (e instanceof Error ? e.message : "erro ao atualizar parcelas"));

    // Venda direta no Asaas (referência "<PRODUTO>-<vendedor>-..."), antes do
    // casamento: sem isso ela podia ser pendurada numa compra antiga do mesmo
    // cliente na Eduzz (migração 0185).
    const { data: diretas, error: erroDiretas } = await admin.rpc("registrar_vendas_asaas_diretas");
    if (erroDiretas) throw new Error(`venda direta: ${erroDiretas.message}`);

    // Casa o que dá e devolve o que casou (o resto fica em asaas_sem_vendedor).
    const { data: casados, error: erroCasar } = await admin.rpc("casar_asaas_com_vendas", {
      p_dias: 90,
    });
    if (erroCasar) throw new Error(`casamento: ${erroCasar.message}`);

    // Aviso de venda no celular, como na Eduzz e na TMB (Fernando, 08/12:
    // "Asaas tb tem que reconhecer e mandar notificação (quando paga)"). Sai
    // uma vez por venda, quando ela entra em sales (1ª parcela paga). As
    // parcelas seguintes não avisam.
    const novas = [
      ...((diretas ?? []) as { cobranca: string }[]),
      ...((casados ?? []) as { cobranca: string }[]),
    ].map((v) => v.cobranca);
    const avisadas = await avisarVendasAsaas(admin, novas).catch(() => 0);

    return NextResponse.json({
      ok: true,
      clientes: clientes.length,
      cobrancas: cobrancas.length,
      parcelas_atualizadas: atualizadas,
      saldo,
      diretas: diretas ?? [],
      atribuidas: casados ?? [],
      avisadas,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "erro desconhecido" },
      { status: 500 }
    );
  }
}

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

function somaDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function linhaCobranca(p: AsaasPaymentFull) {
  return {
    id: p.id,
    cliente_id: p.customer ?? null,
    valor: p.value ?? 0,
    valor_liquido: p.netValue ?? null,
    status: p.status ?? null,
    billing_type: p.billingType ?? null,
    descricao: p.description ?? null,
    numero_fatura: p.invoiceNumber ?? null,
    due_date: p.dueDate ?? null,
    payment_date: p.paymentDate ?? null,
    confirmed_date: p.confirmedDate ?? null,
    credit_date: p.creditDate ?? p.estimatedCreditDate ?? null,
    raw: p,
    synced_at: new Date().toISOString(),
  };
}

async function atualizarParcelasExistentes(
  admin: Admin,
  pagamentos: AsaasPaymentFull[]
): Promise<number> {
  let n = 0;
  for (let i = 0; i < pagamentos.length; i += 100) {
    const lote = pagamentos.slice(i, i + 100);
    const { data, error } = await admin
      .from("asaas_cobrancas")
      .select("id")
      .in(
        "id",
        lote.map((p) => p.id)
      );
    if (error) throw new Error(`parcelas: ${error.message}`);
    const existentes = new Set((data ?? []).map((r) => r.id as string));
    const linhas = lote.filter((p) => existentes.has(p.id)).map(linhaCobranca);
    if (linhas.length === 0) continue;
    const { error: erroUp } = await admin
      .from("asaas_cobrancas")
      .upsert(linhas, { onConflict: "id" });
    if (erroUp) throw new Error(`parcelas: ${erroUp.message}`);
    n += linhas.length;
  }
  return n;
}

// Push "Venda nova" das vendas que o sync acabou de registrar a partir do
// Asaas. Valor: o total do parcelamento, que é o valor gravado na venda.
async function avisarVendasAsaas(admin: Admin, cobrancas: string[]): Promise<number> {
  if (cobrancas.length === 0) return 0;
  const [{ data: vendas }, { data: cobr }] = await Promise.all([
    admin
      .from("sales")
      .select("asaas_payment_id, amount, product, seller_id, sellers(name)")
      .in("asaas_payment_id", cobrancas),
    admin.from("asaas_cobrancas").select("id, billing_type, descricao").in("id", cobrancas),
  ]);
  let n = 0;
  for (const v of vendas ?? []) {
    const c = (cobr ?? []).find((x) => x.id === v.asaas_payment_id);
    const parcelas = Number(/Parcela\s+\d+\s+de\s+(\d+)/i.exec(String(c?.descricao ?? ""))?.[1] ?? 1);
    const vendedor = (v.sellers as { name?: string } | { name?: string }[] | null) ?? null;
    await notificarVenda({
      chave: `asaas:${v.asaas_payment_id}`,
      plataforma: "Asaas",
      valor: Number(v.amount) || 0,
      produto: String(v.product ?? "Canal do Anfitrião").replace(/\s*\(\d+x\)\s*$/, ""),
      vendedor: (Array.isArray(vendedor) ? vendedor[0]?.name : vendedor?.name) ?? null,
      sellerId: (v.seller_id as string | null) ?? null,
      parcelas: parcelas > 1 ? parcelas : null,
      metodo: (c?.billing_type as string | null) ?? null,
    });
    n++;
  }
  return n;
}
