import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadQuoteDocument } from "@/lib/quote-data";
import { QuoteDocument, documentTotals } from "@/components/document/quote-document";
import { FitToWidth } from "@/components/ui/fit-to-width";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { eur } from "@/lib/money";
import { PAGE } from "@/lib/document";
import { ClientActions } from "./client-actions";
import styles from "./client.module.css";

export const metadata: Metadata = { title: "Uw offerte", robots: { index: false, follow: false } };

const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "long", year: "numeric" });

export default function ClientQuotePage({ params }: PageProps<"/q/[token]">) {
  return (
    <Suspense fallback={<p style={{ padding: "var(--space-8)", color: "var(--text-secondary)" }}>Laden...</p>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: PageProps<"/q/[token]">["params"] }) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) notFound();
  // Drafts are never shown: only quotes that were sent have a usable link.
  const loaded = await loadQuoteDocument(createAdminClient(), token, true);
  if (!loaded || loaded.quote.status === "draft") notFound();

  const { doc, quote } = loaded;
  const totals = documentTotals(doc);

  // A newer version that was already sent replaces this one: only that one can still be answered.
  const admin = createAdminClient();
  const { data: self } = await admin.from("quotes").select("request_id, version").eq("id", quote.id).maybeSingle();
  let superseded = false;
  if (self) {
    const { count } = await admin
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("request_id", self.request_id)
      .gt("version", self.version ?? 1)
      .neq("status", "draft");
    superseded = (count ?? 0) > 0;
  }

  let invoiceHref: string | undefined;
  if (quote.status === "approved") {
    const { data: invoice } = await createAdminClient().from("invoices").select("id").eq("quote_id", quote.id).maybeSingle();
    if (invoice) invoiceHref = `/q/${token}/factuur`;
  }

  return (
    <div className={styles.page}>
      <div className={`${styles.bar} no-print`}>
        <Logo size={30} name={doc.company.name} logoUrl={doc.company.logo_url} accent={doc.company.accent_color} />
        <ThemeToggle />
      </div>
      <div className={styles.wrap}>
        {superseded && (
          <p className={styles.notice} role="status">
            Er is een nieuwere versie van deze offerte. Bekijk de recentste versie via de link in uw laatste e-mail.
          </p>
        )}
        <div className={styles.intro}>
          <h1 className={styles.title}>Uw offerte van {doc.company.name}</h1>
          <p className={styles.lead}>
            Bekijk de offerte {doc.number} hieronder. Daarna kunt u ze goedkeuren, een vraag stellen of weigeren.
          </p>
        </div>

        <div className={styles.grid}>
          <div className={styles.doc}>
            <FitToWidth width={Math.round((PAGE.width * 96) / 25.4)}>
              <QuoteDocument data={doc} />
            </FitToWidth>
          </div>

          <aside className={styles.aside} aria-label="Prijs en keuzes">
            <div className={styles.price}>
              <span className={styles.priceLabel}>Totaalprijs incl. btw</span>
              <span className={styles.priceValue}>{eur.format(totals.incl)}</span>
            </div>
            <div className={styles.rows}>
              <div className={styles.row}><span>Prijs excl. btw</span><span className={styles.rowValue}>{eur.format(totals.exclRounded)}</span></div>
              {totals.rounding !== 0 && (
                <div className={styles.row}><span>Afronding inbegrepen</span><span className={styles.rowValue}>{eur.format(totals.rounding)}</span></div>
              )}
              <div className={styles.row}><span>BTW{doc.vatRate}%</span><span className={styles.rowValue}>{eur.format(totals.vat)}</span></div>
            </div>
            {doc.validUntil && <p className={styles.valid}>Geldig tot {dateFmt.format(new Date(doc.validUntil))}.</p>}
            {!superseded && <ClientActions token={token} status={quote.status} invoiceHref={invoiceHref} />}
          </aside>
        </div>
      </div>
    </div>
  );
}
