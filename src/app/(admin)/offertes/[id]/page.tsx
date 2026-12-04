import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { eur, lineTotal, quoteNumber, quoteTotals } from "@/lib/money";
import { quoteStatusLabel } from "@/lib/pipeline";
import { appUrl } from "@/lib/email";
import { AddComponent, PreviewButton, SendQuote, QuantityInput, RemoveLine, SettingsForm } from "./builder-parts";

type Atom = { name: string; sku: string | null; unit_price: number; quantity: number };
type Quote = {
  id: string; number: number; status: string; public_token: string; vat_rate: number; intro_text: string | null; terms_text: string | null; document: { title?: string; footer?: string } | null;
  valid_until: string | null; created_at: string;
  requests: { id: string; title: string; clients: { name: string; email: string } | null } | null;
  quote_lines: { id: string; name: string; quantity: number; unit_price: number; position: number; atoms_snapshot: Atom[] }[];
};

export default async function QuotePage({ params }: PageProps<"/offertes/[id]">) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: quote }, { data: comps }] = await Promise.all([
    supabase
      .from("quotes")
      .select("id, number, status, public_token, vat_rate, intro_text, terms_text, document, valid_until, created_at, requests(id, title, clients(name, email)), quote_lines(id, name, quantity, unit_price, position, atoms_snapshot)")
      .eq("id", id)
      .maybeSingle<Quote>(),
    supabase.from("components").select("id, name").order("name"),
  ]);
  if (!quote) notFound();

  const lines = [...quote.quote_lines].sort((a, b) => a.position - b.position);
  const totals = quoteTotals(lines, quote.vat_rate);
  const editable = quote.status === "draft";
  const card = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 20 } as const;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 300px", gap: 24, maxWidth: 1100, alignItems: "start" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
        <Link href={`/aanvragen/${quote.requests?.id}`} style={{ color: "var(--text-secondary)" }}>← {quote.requests?.title}</Link>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 500 }}>{quoteNumber(quote.number, quote.created_at)}</h1>
            <p style={{ color: "var(--text-secondary)", marginTop: 4 }}>{quote.requests?.clients?.name}</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Badge tone={quote.status === "approved" ? "success" : quote.status === "rejected" ? "danger" : quote.status === "sent" ? "info" : "neutral"}>{quoteStatusLabel(quote.status)}</Badge>
            <PreviewButton href={`/offertes/${quote.id}/voorbeeld`} />
          </div>
        </header>

        <section style={{ ...card, display: "flex", flexDirection: "column", gap: 16 }}>
          {lines.length === 0 && <p style={{ color: "var(--text-secondary)" }}>Nog geen regels. Voeg hieronder een component toe.</p>}
          {lines.map((l) => (
            <div key={l.id} style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 14, borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 12 }}>
                <strong style={{ fontWeight: 500 }}>{l.name}</strong>
                <div style={{ display: "flex", alignItems: "end", gap: 12, fontVariantNumeric: "tabular-nums" }}>
                  {editable ? <QuantityInput quoteId={quote.id} lineId={l.id} quantity={Number(l.quantity)} /> : <span>{Number(l.quantity)} ×</span>}
                  <span style={{ color: "var(--text-secondary)", paddingBottom: 10 }}>{eur.format(Number(l.unit_price))}</span>
                  <strong style={{ fontWeight: 500, minWidth: 90, textAlign: "right", paddingBottom: 10 }}>{eur.format(lineTotal(l))}</strong>
                  {editable && <RemoveLine quoteId={quote.id} lineId={l.id} name={l.name} />}
                </div>
              </div>
              <ul style={{ color: "var(--text-secondary)", paddingLeft: 18, listStyle: "disc", fontSize: 14 }}>
                {l.atoms_snapshot.map((a, i) => (
                  <li key={i}>{a.name}{Number(a.quantity) !== 1 ? ` (${Number(a.quantity)}×)` : ""}</li>
                ))}
              </ul>
            </div>
          ))}
          {editable && (
            <AddComponent quoteId={quote.id} options={(comps ?? []).map((c) => ({ value: c.id, label: c.name }))} />
          )}
        </section>

        {editable && (
          <section style={card}>
            <h2 style={{ fontSize: 18, fontWeight: 500, marginBottom: 14 }}>Instellingen</h2>
            <SettingsForm quoteId={quote.id} vatRate={Number(quote.vat_rate)} validUntil={quote.valid_until} intro={quote.intro_text} terms={quote.terms_text} title={quote.document?.title ?? null} footer={quote.document?.footer ?? null} />
          </section>
        )}
      </div>

      <aside style={{ ...card, position: "sticky", top: 24, display: "flex", flexDirection: "column", gap: 10, fontVariantNumeric: "tabular-nums" }}>
        <Row label="Totaal excl. btw" value={eur.format(totals.excl)} />
        <Row label={`BTW ${Number(quote.vat_rate)}%`} value={eur.format(totals.vat)} />
        <hr style={{ border: 0, borderTop: "1px solid var(--border)" }} />
        <Row label="Totaal incl. btw" value={eur.format(totals.incl)} strong />
        <hr style={{ border: 0, borderTop: "1px solid var(--border)" }} />
        <SendQuote quoteId={quote.id} status={quote.status} link={`${appUrl()}/q/${quote.public_token}`} />
      </aside>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontWeight: strong ? 500 : 400, fontSize: strong ? 18 : 15 }}>
      <span style={{ color: strong ? "var(--foreground)" : "var(--text-secondary)" }}>{label}</span>
      <span>{value}</span>
    </div>
  );
}
