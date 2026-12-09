import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadInvoiceDocument } from "@/lib/invoice-data";
import { QuoteDocument } from "@/components/document/quote-document";
import { PageHeader } from "@/components/ui/page-header";
import { FitToWidth } from "@/components/ui/fit-to-width";
import ui from "@/components/ui/ui.module.css";
import { PAGE } from "@/lib/document";
import { PrintButton } from "../../../offertes/[id]/voorbeeld/print-button";
import styles from "../../../offertes/[id]/voorbeeld/preview.module.css";

export default async function InvoicePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadInvoiceDocument(await createClient(), id, "id");
  if (!loaded) notFound();

  return (
    <div className={ui.page}>
      <div className="no-print">
        <PageHeader
          back={{ href: `/facturen/${id}`, label: "Terug naar de factuur" }}
          title="Voorbeeld"
          description="Zo ziet de klant de factuur. Opslaan als PDF opent het afdrukvenster."
          action={<PrintButton />}
        />
      </div>
      <div className={`doc-pages-wrap ${styles.paper}`}>
        <FitToWidth width={Math.round((PAGE.width * 96) / 25.4)}>
          <QuoteDocument data={loaded.doc} />
        </FitToWidth>
      </div>
    </div>
  );
}
