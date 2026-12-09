import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ButtonLink } from "@/components/ui/button-link";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { InvoiceStatusBadge } from "@/components/ui/status-badge";
import { QuoteDocument } from "@/components/document/quote-document";
import { FitToWidth } from "@/components/ui/fit-to-width";
import ui from "@/components/ui/ui.module.css";
import { eur } from "@/lib/money";
import { appUrl } from "@/lib/email";
import { PAGE } from "@/lib/document";
import { loadInvoiceDocument } from "@/lib/invoice-data";
import { InvoiceActions, InvoiceEditor, PreviewLink } from "./invoice-editor";
import styles from "./invoice.module.css";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadInvoiceDocument(await createClient(), id, "id");
  if (!loaded) notFound();
  const { invoice, doc } = loaded;
  const editable = invoice.status === "created";
  const client = invoice.client;

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: "/facturen", label: "Facturen" }}
        title={`Factuur ${invoice.number}`}
        badge={<InvoiceStatusBadge status={invoice.status} />}
        description={`Voorschot ${invoice.percentage}% op offerte ${invoice.quoteNumber} voor ${client?.name ?? "de klant"}.`}
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          {editable ? (
            <Section id="document" title="Document" hint="Pas de teksten aan. Het voorbeeld onder het formulier verandert meteen mee.">
              <InvoiceEditor
                id={invoice.id}
                title={doc.title ?? ""}
                intro={doc.intro ?? ""}
                terms={doc.terms ?? ""}
                footer={doc.footer ?? ""}
                dueDate={invoice.dueDate}
                doc={doc}
              />
            </Section>
          ) : (
            <>
              <p className={ui.muted}>{invoice.status === "paid" ? "Deze factuur is betaald." : "Deze factuur is verstuurd en kan niet meer aangepast worden."}</p>
              <FitToWidth width={Math.round((PAGE.width * 96) / 25.4)}>
                <QuoteDocument data={doc} />
              </FitToWidth>
            </>
          )}
        </div>

        <aside className={`${ui.card} ${styles.aside}`} aria-label="Totaal en acties">
          <div className={styles.totals}>
            <h2 className={styles.totalsTitle}>Totaal</h2>
            <div className={styles.row}><span>Excl. btw</span><span>{eur.format(invoice.amountExcl)}</span></div>
            <div className={styles.row}><span>BTW {invoice.vatRate}%</span><span>{eur.format(invoice.vat)}</span></div>
            <div className={`${styles.row} ${styles.rowTotal}`}><span>Te betalen incl. btw</span><span>{eur.format(invoice.incl)}</span></div>
          </div>

          <InvoiceActions id={invoice.id} status={invoice.status} hasEmail={!!client?.email} link={`${appUrl()}/q/${invoice.publicToken}/factuur`} />

          <div className={styles.block}>
            <PreviewLink href={`/facturen/${invoice.id}/voorbeeld`} />
            <ButtonLink href={`/offertes/${invoice.quoteId}`} variant="ghost">Bekijk offerte</ButtonLink>
          </div>
        </aside>
      </div>
    </div>
  );
}
