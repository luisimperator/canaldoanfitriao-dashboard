import { NextRequest, NextResponse } from "next/server";
import { getAsaasConfig } from "@/lib/integrations/asaas";

// Cobrança parcelada no Asaas do CdA, criada pelo Foley (Fernando, 07/12:
// "faz no asaas" — boleto de aluno fora da TMB/Eduzz).
//
// Authorization: Bearer <FOLEY_API_TOKEN>
// POST /api/foley/asaas-cobranca
//   { "acao": "consulta", "cpfCnpj": "..." }                       cliente + cobranças (só leitura)
//   { "acao": "criar", "cliente": { nome, cpfCnpj, email, celular, cep, endereco, numero, complemento?, bairro? },
//     "parcelas": 12, "valorParcela": 206.54, "primeiroVencimento": "2026-12-07",
//     "descricao": "...", "externalReference"?: "...", "multaPct"?: 2, "jurosMesPct"?: 1 }
//     -> acha/cria o cliente, liga TODAS as notificações (e-mail, SMS, WhatsApp, ligação),
//        cria o parcelamento em BOLETO e passa parcela de sábado/domingo pra segunda.
//   { "acao": "vencimento", "paymentId": "pay_...", "dueDate": "AAAA-MM-DD" }

export const dynamic = "force-dynamic";

function autorizado(req: NextRequest): boolean {
  const token = process.env.FOLEY_API_TOKEN;
  return Boolean(token) && req.headers.get("authorization") === `Bearer ${token}`;
}

type Json = Record<string, unknown>;

async function asaas(method: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: Json }> {
  const cfg = getAsaasConfig();
  if (!cfg) return { ok: false, status: 500, data: { erro: "Asaas não configurado" } };
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    method,
    headers: {
      access_token: cfg.apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "painel-cda",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  let data: Json = {};
  try {
    data = JSON.parse(text) as Json;
  } catch {
    data = { corpo: text.slice(0, 500) };
  }
  return { ok: res.ok, status: res.status, data };
}

function soDigitos(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

function proximoDiaUtil(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const feriados = new Set(["2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-04-21", "2027-05-01", "2027-05-27", "2027-09-07", "2027-10-12", "2027-11-02", "2027-11-15", "2027-11-20", "2027-12-25"]);
  for (;;) {
    const dia = d.getUTCDay();
    const s = d.toISOString().slice(0, 10);
    if (dia !== 0 && dia !== 6 && !feriados.has(s)) return s;
    d.setUTCDate(d.getUTCDate() + 1);
  }
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Json;
  const acao = String(b.acao ?? "");

  if (acao === "fiscal") {
    // { acao: "fiscal" } -> só leitura: configuração de nota fiscal da conta + últimas notas
    const [info, opcoes, servicos, notas] = await Promise.all([
      asaas("GET", "/fiscalInfo"),
      asaas("GET", "/fiscalInfo/municipalOptions"),
      asaas("GET", "/fiscalInfo/services?limit=50"),
      asaas("GET", "/invoices?limit=20"),
    ]);
    return NextResponse.json({ ok: true, info, opcoes, servicos, notas });
  }

  if (acao === "consulta") {
    const doc = soDigitos(b.cpfCnpj);
    const c = await asaas("GET", `/customers?cpfCnpj=${doc}`);
    const lista = (c.data.data as Json[] | undefined) ?? [];
    const cobr = lista[0] ? await asaas("GET", `/payments?customer=${lista[0].id}&limit=50`) : null;
    return NextResponse.json({ ok: c.ok, status: c.status, clientes: lista, cobrancas: cobr?.data.data ?? [], erro: c.ok ? undefined : c.data });
  }

  if (acao === "vencimento") {
    const r = await asaas("PUT", `/payments/${String(b.paymentId)}`, { dueDate: String(b.dueDate) });
    return NextResponse.json({ ok: r.ok, status: r.status, pagamento: r.data });
  }

  // { acao: "linkCartao", nome, descricao?, valor, parcelasMax?, diasValidade? } -> link de pagamento
  // avulso só no CARTÃO (só com ok de sócio; Fernando 11/12: Ana/Espanha A5E 2.997).
  if (acao === "linkCartao") {
    const valor = Number(b.valor);
    if (!(valor > 0) || !b.nome) return NextResponse.json({ ok: false, erro: "faltam nome/valor" }, { status: 400 });
    const r = await asaas("POST", "/paymentLinks", {
      name: String(b.nome).slice(0, 100),
      description: b.descricao ? String(b.descricao).slice(0, 500) : undefined,
      value: valor,
      billingType: "CREDIT_CARD",
      chargeType: Number(b.parcelasMax ?? 1) > 1 ? "INSTALLMENT" : "DETACHED",
      maxInstallmentCount: Number(b.parcelasMax ?? 1) > 1 ? Number(b.parcelasMax) : undefined,
      dueDateLimitDays: Number(b.diasValidade ?? 3),
      notificationEnabled: false,
    });
    return NextResponse.json({ ok: r.ok, status: r.status, link: r.data });
  }

  if (acao === "consultaLink") {
    const id = String(b.linkId ?? "");
    const l = await asaas("GET", `/paymentLinks/${id}`);
    const p = await asaas("GET", `/payments?paymentLink=${id}&limit=20`);
    return NextResponse.json({ ok: l.ok, link: l.data, pagamentos: p.data });
  }

  if (acao === "encargos") {
    // { acao: "encargos", paymentId, multaPct, jurosMesPct } -> multa (%) e juros ao mês (%) de atraso numa parcela
    const r = await asaas("PUT", `/payments/${String(b.paymentId)}`, {
      fine: { value: Number(b.multaPct), type: "PERCENTAGE" },
      interest: { value: Number(b.jurosMesPct) },
    });
    return NextResponse.json({ ok: r.ok, status: r.status, pagamento: r.data });
  }

  if (acao === "notificacoes") {
    // { acao: "notificacoes", customerId, celular? } -> atualiza o celular (se vier) e liga todos os avisos;
    // sem celular válido, liga só o e-mail.
    const customerId = String(b.customerId ?? "");
    if (!customerId.startsWith("cus_")) return NextResponse.json({ ok: false, erro: "customerId inválido" }, { status: 400 });
    const cel = soDigitos(b.celular).replace(/^55(?=\d{10,11}$)/, "");
    let clienteAtualizado: Json | undefined;
    if (cel) {
      const u = await asaas("PUT", `/customers/${customerId}`, { mobilePhone: cel, notificationDisabled: false });
      if (!u.ok) return NextResponse.json({ ok: false, etapa: "celular", erro: u.data }, { status: 502 });
      clienteAtualizado = { mobilePhone: u.data.mobilePhone };
    }
    const c = await asaas("GET", `/customers/${customerId}`);
    const temCel = Boolean(c.data.mobilePhone);
    const notifs = await asaas("GET", `/customers/${customerId}/notifications`);
    const out: Json[] = [];
    for (const n of ((notifs.data.data as Json[] | undefined) ?? [])) {
      const u = await asaas("PUT", `/notifications/${n.id}`, {
        enabled: true,
        emailEnabledForCustomer: true,
        smsEnabledForCustomer: temCel,
        // ligação o Asaas só aceita em PAYMENT_OVERDUE
        phoneCallEnabledForCustomer: temCel && n.event === "PAYMENT_OVERDUE",
        whatsappEnabledForCustomer: temCel && n.event !== "SEND_LINHA_DIGITAVEL",
      });
      out.push({ evento: n.event, dias: n.scheduleOffset, ok: u.ok, email: u.data.emailEnabledForCustomer, sms: u.data.smsEnabledForCustomer, whatsapp: u.data.whatsappEnabledForCustomer, ligacao: u.data.phoneCallEnabledForCustomer, erro: u.ok ? undefined : u.data });
    }
    return NextResponse.json({ ok: out.length > 0 && out.every((x) => x.ok), customerId, celular: c.data.mobilePhone ?? null, clienteAtualizado, notificacoes: out });
  }

  if (acao !== "criar") return NextResponse.json({ ok: false, erro: "acao inválida" }, { status: 400 });

  const cli = (b.cliente ?? {}) as Json;
  const doc = soDigitos(cli.cpfCnpj);
  const parcelas = Number(b.parcelas);
  const valorParcela = Number(b.valorParcela);
  const venc = String(b.primeiroVencimento ?? "");
  if (!doc || !cli.nome || !cli.email || !parcelas || !valorParcela || !/^\d{4}-\d{2}-\d{2}$/.test(venc)) {
    return NextResponse.json({ ok: false, erro: "faltam dados (nome, cpfCnpj, email, parcelas, valorParcela, primeiroVencimento)" }, { status: 400 });
  }

  const dadosCliente = {
    name: String(cli.nome),
    cpfCnpj: doc,
    email: String(cli.email),
    mobilePhone: soDigitos(cli.celular).replace(/^55(?=\d{10,11}$)/, ""),
    postalCode: soDigitos(cli.cep) || undefined,
    address: cli.endereco ? String(cli.endereco) : undefined,
    addressNumber: cli.numero ? String(cli.numero) : undefined,
    complement: cli.complemento ? String(cli.complemento) : undefined,
    province: cli.bairro ? String(cli.bairro) : undefined,
    notificationDisabled: false,
  };

  // 1) cliente: reaproveita pelo CPF/CNPJ (atualiza os dados) ou cria
  const busca = await asaas("GET", `/customers?cpfCnpj=${doc}`);
  if (!busca.ok) return NextResponse.json({ ok: false, etapa: "busca cliente", erro: busca.data }, { status: 502 });
  const existente = ((busca.data.data as Json[] | undefined) ?? []).find((c) => !c.deleted);
  const cr = existente
    ? await asaas("PUT", `/customers/${existente.id}`, dadosCliente)
    : await asaas("POST", "/customers", dadosCliente);
  if (!cr.ok) return NextResponse.json({ ok: false, etapa: "cliente", erro: cr.data }, { status: 502 });
  const customerId = String(cr.data.id);

  // 2) todas as notificações ligadas pro cliente
  const notifs = await asaas("GET", `/customers/${customerId}/notifications`);
  const notifResultado: Json[] = [];
  for (const n of ((notifs.data.data as Json[] | undefined) ?? [])) {
    const u = await asaas("PUT", `/notifications/${n.id}`, {
      enabled: true,
      emailEnabledForCustomer: true,
      smsEnabledForCustomer: true,
      phoneCallEnabledForCustomer: n.event === "PAYMENT_OVERDUE",
      whatsappEnabledForCustomer: n.event !== "SEND_LINHA_DIGITAVEL",
    });
    notifResultado.push({ evento: n.event, ok: u.ok, erro: u.ok ? undefined : u.data });
  }

  // 3) parcelamento em boleto
  const pagamento: Json = {
    customer: customerId,
    billingType: "BOLETO",
    dueDate: venc,
    installmentCount: parcelas,
    installmentValue: valorParcela,
    description: String(b.descricao ?? ""),
    externalReference: b.externalReference ? String(b.externalReference) : undefined,
  };
  if (b.multaPct !== undefined) pagamento.fine = { value: Number(b.multaPct), type: "PERCENTAGE" };
  if (b.jurosMesPct !== undefined) pagamento.interest = { value: Number(b.jurosMesPct) };
  const pr = await asaas("POST", "/payments", pagamento);
  if (!pr.ok) return NextResponse.json({ ok: false, etapa: "cobrança", customerId, notificacoes: notifResultado, erro: pr.data }, { status: 502 });

  // 4) parcelas: fim de semana/feriado -> próximo dia útil
  const installment = String(pr.data.installment ?? "");
  const lista = installment ? await asaas("GET", `/payments?installment=${installment}&limit=100`) : null;
  const parcelasOut: Json[] = [];
  const ordenadas = (((lista?.data.data as Json[] | undefined) ?? [pr.data]) as Json[]).sort(
    (a, z) => Number(a.installmentNumber ?? 0) - Number(z.installmentNumber ?? 0),
  );
  for (const p of ordenadas) {
    let due = String(p.dueDate);
    const util = proximoDiaUtil(due);
    let ajuste: Json | undefined;
    if (util !== due) {
      const u = await asaas("PUT", `/payments/${p.id}`, { dueDate: util });
      ajuste = { de: due, para: util, ok: u.ok, erro: u.ok ? undefined : u.data };
      if (u.ok) due = util;
    }
    parcelasOut.push({ n: p.installmentNumber, id: p.id, valor: p.value, vencimento: due, invoiceUrl: p.invoiceUrl, bankSlipUrl: p.bankSlipUrl, ajuste });
  }

  return NextResponse.json({ ok: true, customerId, clienteNovo: !existente, installment, notificacoes: notifResultado, parcelas: parcelasOut });
}
