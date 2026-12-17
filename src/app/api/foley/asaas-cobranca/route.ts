import { NextRequest, NextResponse } from "next/server";
import { createAsaasTransfer, getAsaasConfig } from "@/lib/integrations/asaas";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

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
//   { "acao": "saldo" } / { "acao": "estornar", "paymentId", "valor"?, "descricao"? } / { "acao": "estornos", "paymentId" }
//   { "acao": "fiscal" } / { "acao": "fiscalConfig", "campos": {...} } / { "acao": "notaPrevia", "paymentId": "pay_...", ... }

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

  if (acao === "fiscalConfig") {
    // { acao: "fiscalConfig", campos: { municipalInscription, simpleNationalType, cnae, nbsCode,
    //   nationalPortalTaxCalculationRegime, specialTaxRegime, rpsSerie, rpsNumber, email, ... } }
    // -> POST /fiscalInfo (multipart). Credenciais (senha, token, certificado, usuário) NUNCA vão
    //    por aqui, pra não sobrescrever o que já está gravado. O e-mail (obrigatório) vem do que já
    //    está gravado se não for informado. Não liga o Portal Nacional (isso apaga credenciais).
    const permitidos = [
      "email", "municipalInscription", "simplesNacional", "simpleNationalType", "simpleNationalIbsCbsTaxRegime",
      "culturalProjectsPromoter", "cnae", "specialTaxRegime", "serviceListItem", "nbsCode", "rpsSerie",
      "rpsNumber", "loteNumber", "nationalPortalTaxCalculationRegime", "serviceProvisionCityDefaultType",
    ];
    const campos = (b.campos ?? {}) as Json;
    const recusados = Object.keys(campos).filter((k) => !permitidos.includes(k));
    if (recusados.length) return NextResponse.json({ ok: false, erro: "campos não permitidos", recusados }, { status: 400 });
    const atual = await asaas("GET", "/fiscalInfo");
    const form = new FormData();
    if (campos.email === undefined && atual.data.email) form.append("email", String(atual.data.email));
    for (const [k, v] of Object.entries(campos)) if (v !== undefined && v !== null) form.append(k, String(v));
    const cfg = getAsaasConfig();
    if (!cfg) return NextResponse.json({ ok: false, erro: "Asaas não configurado" }, { status: 500 });
    const res = await fetch(`${cfg.baseUrl}/fiscalInfo`, {
      method: "POST",
      headers: { access_token: cfg.apiKey, Accept: "application/json", "User-Agent": "painel-cda" },
      body: form,
      cache: "no-store",
    });
    const text = await res.text();
    let data: Json = {};
    try {
      data = JSON.parse(text) as Json;
    } catch {
      data = { corpo: text.slice(0, 500) };
    }
    const depois = await asaas("GET", "/fiscalInfo");
    return NextResponse.json({ ok: res.ok, status: res.status, resposta: data, antes: atual.data, depois: depois.data });
  }

  if (acao === "notaPrevia") {
    // { acao: "notaPrevia", paymentId, serviceDescription, municipalServiceCode, municipalServiceName,
    //   federalServiceTaxCode?, nbsCode?, iss?, effectiveDate?, observations? }
    // -> NÃO cria nada: lê a cobrança e o cliente e devolve o corpo que iria pro POST /invoices.
    const p = await asaas("GET", `/payments/${String(b.paymentId)}`);
    if (!p.ok) return NextResponse.json({ ok: false, status: p.status, erro: p.data }, { status: 400 });
    const c = await asaas("GET", `/customers/${String(p.data.customer)}`);
    const corpo: Json = {
      payment: p.data.id,
      serviceDescription: String(b.serviceDescription ?? p.data.description ?? ""),
      observations: String(b.observations ?? ""),
      value: p.data.value,
      deductions: 0,
      effectiveDate: String(b.effectiveDate ?? new Date().toISOString().slice(0, 10)),
      municipalServiceCode: b.municipalServiceCode,
      municipalServiceName: b.municipalServiceName,
      ...(b.federalServiceTaxCode ? { federalServiceTaxCode: b.federalServiceTaxCode } : {}),
      taxes: {
        retainIss: false,
        iss: Number(b.iss ?? 0),
        pis: 0,
        cofins: 0,
        csll: 0,
        inss: 0,
        ir: 0,
        ...(b.nbsCode ? { nbsCode: String(b.nbsCode) } : {}),
      },
    };
    return NextResponse.json({
      ok: true,
      previa: corpo,
      cobranca: { id: p.data.id, valor: p.data.value, status: p.data.status, pagoEm: p.data.paymentDate ?? p.data.clientPaymentDate, forma: p.data.billingType, descricao: p.data.description, parcela: p.data.installmentNumber },
      tomador: c.ok ? { id: c.data.id, nome: c.data.name, cpfCnpj: c.data.cpfCnpj, email: c.data.email, endereco: c.data.address, numero: c.data.addressNumber, complemento: c.data.complement, bairro: c.data.province, cep: c.data.postalCode, cidade: c.data.cityName, uf: c.data.state } : c.data,
    });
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

  // { acao: "cancelarParcelamento", installmentId } -> apaga o carnê inteiro (DELETE /installments/{id}),
  // só se nenhuma parcela foi paga (carnê emitido errado; Gusta 16/12).
  if (acao === "cancelarParcelamento") {
    const id = String(b.installmentId ?? "");
    if (!id) return NextResponse.json({ ok: false, erro: "falta installmentId" }, { status: 400 });
    const p = await asaas("GET", `/installments/${id}/payments?limit=100`);
    const parcelas = ((p.data.data as Json[] | undefined) ?? []);
    const pagas = parcelas.filter((x) => !["PENDING", "OVERDUE"].includes(String(x.status)));
    if (!p.ok || pagas.length) return NextResponse.json({ ok: false, erro: "tem parcela paga ou erro na consulta", pagas, consulta: p.data }, { status: 409 });
    const r = await asaas("DELETE", `/installments/${id}`);
    const depois = await asaas("GET", `/installments/${id}/payments?limit=100`);
    return NextResponse.json({ ok: r.ok, status: r.status, resultado: r.data, parcelasAntes: parcelas.length, depois: depois.data });
  }

  // { acao: "saldo" } -> saldo da conta Asaas do CdA (só leitura).
  if (acao === "saldo") {
    const r = await asaas("GET", "/finance/balance");
    return NextResponse.json({ ok: r.ok, status: r.status, saldo: r.data });
  }

  // { acao: "estornar", paymentId, valor?, descricao? } -> estorno (POST /payments/{id}/refund).
  // Só com ordem de sócio (Fernando 17/12: reembolso da Beth Aranha).
  if (acao === "estornar") {
    const id = String(b.paymentId ?? "");
    if (!id) return NextResponse.json({ ok: false, erro: "falta paymentId" }, { status: 400 });
    const corpo: Json = {};
    if (b.valor !== undefined) corpo.value = Number(b.valor);
    if (b.descricao) corpo.description = String(b.descricao).slice(0, 200);
    const r = await asaas("POST", `/payments/${id}/refund`, corpo);
    const depois = await asaas("GET", `/payments/${id}`);
    return NextResponse.json({ ok: r.ok, status: r.status, resultado: r.data, depois: { status: depois.data.status, refunds: depois.data.refunds } });
  }

  // { acao: "pixReembolso", reservaId, pixKey, pixKeyType } -> Pix de saída do Asaas pro cliente,
  // no valor EXATO de uma linha ATIVA de asaas_reservas (boleto não estorna pela API).
  // Só com saldo pra cobrir; encerra a reserva com o id da transferência (Fernando 17/12, Beth Aranha).
  if (acao === "pixReembolso") {
    const admin = getSupabaseAdmin();
    const cfg = getAsaasConfig();
    if (!admin || !cfg) return NextResponse.json({ ok: false, erro: "sem Supabase/Asaas" }, { status: 500 });
    const reservaId = String(b.reservaId ?? "");
    const pixKey = String(b.pixKey ?? "").trim();
    const pixKeyType = String(b.pixKeyType ?? "").toUpperCase();
    if (!reservaId || !pixKey || !["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"].includes(pixKeyType))
      return NextResponse.json({ ok: false, erro: "faltam reservaId/pixKey/pixKeyType" }, { status: 400 });
    const { data: res, error } = await admin.from("asaas_reservas").select("*").eq("id", reservaId).eq("ativa", true).maybeSingle();
    if (error || !res) return NextResponse.json({ ok: false, erro: "reserva ativa não encontrada", detalhe: error?.message }, { status: 404 });
    const valor = Number((res as Json).valor);
    const saldo = await asaas("GET", "/finance/balance");
    const bal = Number(saldo.data.balance);
    if (!(bal >= valor)) return NextResponse.json({ ok: false, erro: "saldo insuficiente", saldo: bal, valor }, { status: 409 });
    try {
      const t = await createAsaasTransfer(cfg, {
        value: valor,
        operationType: "PIX",
        pixAddressKey: pixKey,
        pixAddressKeyType: pixKeyType,
        description: String((res as Json).motivo ?? "Reembolso").slice(0, 140),
      });
      await admin.from("asaas_reservas").update({ ativa: false, encerrada_em: new Date().toISOString(), obs: `transfer ${t.id} ${t.status}` }).eq("id", reservaId);
      return NextResponse.json({ ok: true, transferencia: t, saldoAntes: bal });
    } catch (e) {
      return NextResponse.json({ ok: false, erro: e instanceof Error ? e.message : "falha no Pix", saldo: bal }, { status: 502 });
    }
  }

  // { acao: "transferencia", id } -> status de uma transferência (só leitura).
  if (acao === "transferencia") {
    const r = await asaas("GET", `/transfers/${String(b.id ?? "")}`);
    return NextResponse.json({ ok: r.ok, status: r.status, transferencia: r.data });
  }

  // { acao: "estornos", paymentId } -> estornos da cobrança (só leitura).
  if (acao === "estornos") {
    const id = String(b.paymentId ?? "");
    const p = await asaas("GET", `/payments/${id}`);
    const r = await asaas("GET", `/payments/${id}/refunds`);
    return NextResponse.json({ ok: p.ok, status: p.data.status, refunds: p.data.refunds, lista: r.data });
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
    // forma "CARTAO": parcelado no cartão pra cliente já cadastrado (fatura pede só o cartão; Fernando 17/12, lead de Portugal)
    billingType: b.forma === "CARTAO" ? "CREDIT_CARD" : "BOLETO",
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
