import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadQuoteDocument } from "@/lib/quote-data";
import { QuoteDocument } from "@/components/document/quote-document";
import { PageHeader } from "@/components/ui/page-header";
import { FitToWidth } from "@/components/ui/fit-to-width";
import ui from "@/components/ui/ui.module.css";
import { PAGE } from "@/lib/document";
import { PrintButton } from "./print-button";
import styles from "./preview.module.css";

export default async function PreviewPage({ params }: PageProps<"/offertes/[id]/voorbeeld">) {
  const { id } = await params;
  const supabase = await createClient();
  const loaded = await loadQuoteDocument(supabase, id);
  if (!loaded) notFound();

  return (
    <div className={ui.page}>
      <div className="no-print">
        <PageHeader
          back={{ href: `/offertes/${id}`, label: "Terug naar de offerte" }}
          title="Voorbeeld"
          description="Zo ziet de klant de offerte. Opslaan als PDF opent het afdrukvenster."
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
