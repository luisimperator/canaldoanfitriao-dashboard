import { rvOrdemResposta } from "@/lib/rv-ordem-lp";
import { RV_VIDABOA } from "@/lib/rv-vidaboa-lp";

// Ordem do dia do Rômulo Visita (conteúdo em src/lib/rv-vidaboa-lp.ts):
// link.canaldoanfitriao.com.br/internos/rv-vidaboa. Uma semana depois da gravação
// redireciona pro YouTube do Canal.

export const dynamic = "force-dynamic";

export function GET() {
  return rvOrdemResposta(RV_VIDABOA);
}
