import { rvOrdemResposta } from "@/lib/rv-ordem-lp";
import { RV_MARCIA } from "@/lib/rv-marcia-lp";

// Ordem do dia do Rômulo Visita (conteúdo em src/lib/rv-marcia-lp.ts):
// link.canaldoanfitriao.com.br/internos/rv-marcia. Uma semana depois da gravação
// redireciona pro YouTube do Canal.

export const dynamic = "force-dynamic";

export function GET() {
  return rvOrdemResposta(RV_MARCIA);
}
