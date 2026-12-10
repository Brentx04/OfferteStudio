import { quoteNumber } from "@/lib/money";
import { getCompany } from "@/lib/company";
import type { QuoteDocData } from "@/components/document/quote-document";
import type { DocLine } from "@/lib/document";

type Row = {
  id: string; number: number; status: string; vat_rate: number; intro_text: string | null;
  terms_text: string | null; document: { title?: string; footer?: string } | null;
  valid_until: string | null; created_at: string;
  total_excl_vat: number | string | null; rounding: number | string | null;
  requests: { clients: NonNullable<QuoteDocData["client"]> | null } | null;
  quote_lines: (DocLine & { position: number })[];
};

// Works with any Supabase client (admin session or service role).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely typed on purpose, the client generics differ per caller
export async function loadQuoteDocument(supabase: any, quoteId: string, byToken = false) {
  const q = supabase
    .from("quotes")
    .select(
      "id, number, status, vat_rate, intro_text, terms_text, document, valid_until, created_at, total_excl_vat, rounding, requests(clients(name, email, address, vat_number)), quote_lines(id, name, quantity, unit_price, position, atoms_snapshot, line_type, position_code, depth, unit, meetcode)",
    );
  const [{ data: row }, company] = await Promise.all([
    (byToken ? q.eq("public_token", quoteId) : q.eq("id", quoteId)).maybeSingle() as Promise<{ data: Row | null }>,
    getCompany(),
  ]);
  if (!row) return null;

  // Snapshot stored when the quote was sent: the rounded excl. VAT total and the rounding.
  const snapshot =
    row.total_excl_vat != null && row.rounding != null
      ? { exclRounded: Number(row.total_excl_vat), rounding: Number(row.rounding) }
      : null;

  const doc: QuoteDocData = {
    number: quoteNumber(row.number, row.created_at),
    date: row.created_at,
    validUntil: row.valid_until,
    vatRate: Number(row.vat_rate),
    title: row.document?.title ?? null,
    intro: row.intro_text,
    terms: row.terms_text,
    footer: row.document?.footer ?? null,
    company,
    client: row.requests?.clients ?? null,
    lines: [...row.quote_lines].sort((a, b) => a.position - b.position),
    snapshot,
  };
  return { quote: { id: row.id, status: row.status }, doc };
}
