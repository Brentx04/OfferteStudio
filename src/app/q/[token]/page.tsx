import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadQuoteDocument } from "@/lib/quote-data";
import { QuoteDocument } from "@/components/document/quote-document";
import { ThemeToggle } from "@/components/theme-toggle";
import { eur, quoteTotals } from "@/lib/money";
import { ClientActions } from "./client-actions";

export const metadata: Metadata = { title: "Uw offerte", robots: { index: false, follow: false } };

export default function ClientQuotePage({ params }: PageProps<"/q/[token]">) {
  return (
    <Suspense fallback={<p style={{ padding: 32, color: "var(--text-secondary)" }}>Laden...</p>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: PageProps<"/q/[token]">["params"] }) {
  const { token } = await params;
  // Drafts are never shown: only quotes that were sent have a usable link.
  const loaded = await loadQuoteDocument(createAdminClient(), token, true);
  if (!loaded || loaded.quote.status === "draft") notFound();

  const { doc, quote } = loaded;
  const totals = quoteTotals(doc.lines, doc.vatRate);

  return (
    <div style={{ minHeight: "100vh", background: "var(--surface-sunken, rgba(127,127,127,.1))" }}>
      <div style={{ position: "absolute", top: 16, right: 16 }}>
        <ThemeToggle />
      </div>
      <div className="client-grid" style={{ padding: 24, maxWidth: 1240, margin: "0 auto" }}>
        <div style={{ overflowX: "auto", minWidth: 0 }}>
          <QuoteDocument data={doc} />
        </div>

        <aside
          className="client-aside"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 16,
            padding: 24,
            display: "flex",
            flexDirection: "column",
            gap: 14,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <div>
            <div style={{ color: "var(--text-secondary)", fontSize: 14 }}>Offerte {doc.number}</div>
            <h1 style={{ fontSize: 20, fontWeight: 500, marginTop: 2 }}>{doc.company.name}</h1>
          </div>
          <Row label="Prijs excl. btw" value={eur.format(totals.excl)} />
          <Row label={`BTW ${doc.vatRate}%`} value={eur.format(totals.vat)} />
          <hr style={{ border: 0, borderTop: "1px solid var(--border)", width: "100%" }} />
          <Row label="Prijs incl. btw" value={eur.format(totals.incl)} strong />
          <ClientActions token={token} status={quote.status} />
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontWeight: strong ? 500 : 400, fontSize: strong ? 20 : 15 }}>
      <span style={{ color: strong ? "var(--foreground)" : "var(--text-secondary)" }}>{label}</span>
      <span>{value}</span>
    </div>
  );
}
