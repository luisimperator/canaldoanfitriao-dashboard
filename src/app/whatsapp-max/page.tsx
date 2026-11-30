import { PageHeader } from "@/components/ui";
import { MaxWhatsApp } from "@/components/MaxWhatsApp";

export const dynamic = "force-dynamic";

// WhatsApp do Max: as conversas do Max (concierge do CdA), no visual do
// WhatsApp, atualizando sozinho. Só leitura, lendo o espelho do app do Max.
export default function WhatsappMaxPage() {
  return (
    <div>
      <PageHeader title="WhatsApp do Max" subtitle="As conversas do Max, ao vivo (só leitura)" />
      <MaxWhatsApp />
    </div>
  );
}
