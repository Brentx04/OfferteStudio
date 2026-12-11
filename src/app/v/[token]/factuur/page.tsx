import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadInvoiceDocument } from "@/lib/invoice-data";
import { QuoteDocument } from "@/components/document/quote-document";
import { FitToWidth } from "@/components/ui/fit-to-width";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import ui from "@/components/ui/ui.module.css";
import { PrintButton } from "@/app/(admin)/offertes/[id]/voorbeeld/print-button";
import { eur } from "@/lib/money";
import { PAGE } from "@/lib/document";
import styles from "@/app/q/[token]/client.module.css";

export const metadata: Metadata = { title: "Uw factuur", robots: { index: false, follow: false } };

const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" });

export default function ClientStatementInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p style={{ padding: "var(--space-8)", color: "var(--text-secondary)" }}>Laden...</p>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) notFound();
  const supabase = createAdminClient();
  const { data: st } = await supabase.from("progress_statements").select("id, status").eq("public_token", token).maybeSingle();
  if (!st || st.status === "concept") notFound();
  const { data: inv } = await supabase.from("invoices").select("id").eq("progress_statement_id", st.id).maybeSingle();
  if (!inv) notFound();
  const loaded = await loadInvoiceDocument(supabase, inv.id, "id");
  if (!loaded) notFound();

  const { doc, invoice } = loaded;
  const paid = invoice.status === "paid";
  const due = dateFmt.format(new Date(invoice.dueDate));

  return (
    <div className={styles.page}>
      <div className={`${styles.bar} no-print`}>
        <Logo size={30} name={doc.company.name} logoUrl={doc.company.logo_url} accent={doc.company.accent_color} />
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-3)" }}>
          <PrintButton />
          <ThemeToggle />
        </div>
      </div>
      <div className={styles.wrap}>
        <div className={styles.intro}>
          <h1 className={styles.title}>Factuur {invoice.number} van {doc.company.name}</h1>
          <p className={styles.lead}>
            {paid
              ? "Deze factuur is betaald. Bedankt."
              : `Factuur voor ${invoice.statement?.label ?? "de vorderingsstaat"}. Gelieve te betalen voor ${due}.`}
          </p>
        </div>

        <div className={styles.grid}>
          <div className={styles.doc}>
            <FitToWidth width={Math.round((PAGE.width * 96) / 25.4)}>
              <QuoteDocument data={doc} />
            </FitToWidth>
          </div>

          <aside className={styles.aside} aria-label="Betaalgegevens">
            <div className={styles.price}>
              <span className={styles.priceLabel}>{paid ? "Betaald" : "Te betalen incl. btw"}</span>
              <span className={styles.priceValue}>{eur.format(invoice.incl)}</span>
            </div>
            <div className={styles.rows}>
              <div className={styles.row}><span>Prijs excl. btw</span><span className={styles.rowValue}>{eur.format(invoice.amountExcl)}</span></div>
              <div className={styles.row}><span>BTW {invoice.vatRate}%</span><span className={styles.rowValue}>{eur.format(invoice.vat)}</span></div>
              <div className={styles.row}><span>Vervaldatum</span><span className={styles.rowValue}>{due}</span></div>
              <div className={styles.row}><span>Gestructureerde mededeling</span><span className={`${styles.rowValue} ${ui.num}`}>{invoice.reference}</span></div>
            </div>
            {(st.status === "ingediend" || st.status === "goedgekeurd") && (
              <ButtonLink href={`/v/${token}/afdruk`} variant="secondary">Vorderingsstaat bekijken (PDF)</ButtonLink>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
