import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { registrarClique, repassarTodos, turmaParaCompra, vendasImersaoFechadas } from "@/lib/imersao";
import { servirLpFechada } from "@/lib/imersao-lp-rota";
import { paginaAviso } from "@/lib/imersao-pagina";

// Botão "Garantir meu ingresso" da LP: registra o clique (funil da turma) e
// manda pro checkout da Eduzz (IMERSAO_CHECKOUT_URL) com todos os parâmetros
// da visita (UTMs, fbclid…) — é pelas UTMs que a venda chega no webhook com a
// origem e o comprador aparece com utm_* no painel.

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Pausa das vendas (Gusta, 18/12): não manda mais pra Eduzz.
  if (vendasImersaoFechadas()) return servirLpFechada(req.nextUrl.searchParams.get("v") === "curta" ? "curta" : "longa");
  const params = req.nextUrl.searchParams;
  const checkout = process.env.IMERSAO_CHECKOUT_URL?.trim() || null;
  const destino = checkout ? repassarTodos(params, checkout, ["v"]) : null;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await registrarClique(supabase, { headers: req.headers, params }, {
      rota: "checkout",
      turma_data: turmaParaCompra(new Date()),
      momento: destino ? "checkout" : "sem_checkout",
      destino,
      variante: params.get("v") === "curta" ? "curta" : "longa",
    });
  }

  if (!destino) {
    return paginaAviso("As vendas abrem em instantes", [
      "Estamos terminando de liberar o checkout. Esta página atualiza sozinha.",
    ]);
  }
  return NextResponse.redirect(destino, 302);
}
