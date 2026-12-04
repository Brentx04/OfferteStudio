import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadQuoteDocument } from "@/lib/quote-data";
import { QuoteDocument } from "@/components/document/quote-document";
import { PrintButton } from "./print-button";

export default async function PreviewPage({ params }: PageProps<"/offertes/[id]/voorbeeld">) {
  const { id } = await params;
  const supabase = await createClient();
  const loaded = await loadQuoteDocument(supabase, id);
  if (!loaded) notFound();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <Link href={`/offertes/${id}`} style={{ color: "var(--text-secondary)" }}>← Terug naar offerte</Link>
        <PrintButton />
      </div>
      <div style={{ background: "var(--surface-sunken, rgba(127,127,127,.12))", borderRadius: 14, padding: 24, overflowX: "auto" }} className="doc-pages-wrap">
        <QuoteDocument data={loaded.doc} />
      </div>
    </div>
  );
}
