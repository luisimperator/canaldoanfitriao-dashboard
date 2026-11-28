import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { PESSOA_KEYS } from "@/lib/imersao";
import { emailDoLink, escolherTurmaAVenda, escolherTurmaDoComprador } from "@/lib/imersao-escolha";
import { paginaEncerrada } from "@/lib/imersao-pagina";
import { turmasParaImersao } from "@/lib/imersao-sala";

// Link PERMANENTE da sala de quem comprou a Imersão:
// link.canaldoanfitriao.com.br/imersao/minha-sala?e=<email>
//
// Pra e-mail/mensagem que não muda toda semana (e-mail 1 da jornada de
// boas-vindas do Mailchimp: ?e=*|URL:EMAIL|*). Procura o e-mail em
// imersao_compradores (status pago) e dá 302 pro /i/<codigo> da turma que a
// pessoa comprou e ainda não terminou (ver escolherTurmaDoComprador).
// Não achou o e-mail: turma À VENDA, igual ao /imersao/obrigado (sem turma à
// venda com codigo: /imersao, que decide sozinho).
//
// O destino NUNCA leva o e-mail nem outro dado da pessoa: sai "e", "email" e
// os campos de participante (nome, telefone...); ficam UTMs e o resto da query.

export const dynamic = "force-dynamic";

const TIRAR = new Set<string>(["e", ...PESSOA_KEYS]);

function para(req: NextRequest, pathname: string): Response {
  const destino = req.nextUrl.clone();
  destino.pathname = pathname;
  for (const k of [...destino.searchParams.keys()]) {
    if (TIRAR.has(k.toLowerCase())) destino.searchParams.delete(k);
  }
  const r = NextResponse.redirect(destino, 302);
  r.headers.set("Cache-Control", "no-store");
  r.headers.set("Referrer-Policy", "no-referrer");
  return r;
}

export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  const agora = new Date();
  if (!supabase) return para(req, "/imersao");

  const turmas = await turmasParaImersao(supabase);
  const email = emailDoLink(req.nextUrl.searchParams.get("e") ?? req.nextUrl.searchParams.get("email"));

  let datas: string[] = [];
  if (email) {
    const { data } = await supabase
      .from("imersao_compradores")
      .select("turma_data")
      .eq("email", email)
      .eq("status", "pago");
    datas = ((data as { turma_data: string }[] | null) ?? []).map((r) => r.turma_data);
  }

  const minha = escolherTurmaDoComprador(turmas, datas, agora);
  if (minha.tipo !== "sem_compra") {
    if (minha.turma.codigo) return para(req, `/i/${encodeURIComponent(minha.turma.codigo)}`);
    // Turma antiga, sem codigo: o /imersao ainda serve ela enquanto não termina.
    return minha.tipo === "turma" ? para(req, "/imersao") : paginaEncerrada();
  }

  const aVenda = escolherTurmaAVenda(turmas, agora);
  if (aVenda.tipo === "redireciona" && aVenda.turma.codigo) {
    return para(req, `/i/${encodeURIComponent(aVenda.turma.codigo)}`);
  }
  return para(req, "/imersao");
}
