import { PageHeader } from "@/components/ui";
import { MaxWhatsApp } from "@/components/MaxWhatsApp";

export const dynamic = "force-dynamic";

// WhatsApp do Max: as conversas do Max (concierge do CdA), no visual do
// WhatsApp, atualizando sozinho, lendo o espelho do app do Max. Em cada
// conversa dá pra deixar uma nota interna pro Max (o cliente não vê).
export default function WhatsappMaxPage() {
  return (
    <div>
      <PageHeader title="WhatsApp do Max" subtitle="As conversas do Max, ao vivo · nota interna pro Max e mensagem direta pro cliente em cada conversa" />
      <MaxWhatsApp />
    </div>
  );
}
