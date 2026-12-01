// Feedback das calls pro Foley entregar pelo número dele (Fernando, 01/12,
// opção a). Mesma rota do OpenClaw: GET lista os pendentes, POST marca a
// entrega. Authorization: Bearer <FOLEY_API_TOKEN>.
export { GET, POST } from "@/app/api/openclaw/feedbacks/route";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
