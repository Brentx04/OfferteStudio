import { quoteNumber } from "@/lib/money";
import type { QuoteDocData } from "@/components/document/quote-document";
import type { DocLine } from "@/lib/document";

type Row = {
  id: string; number: number; status: string; vat_rate: number; intro_text: string | null;
  terms_text: string | null; document: { title?: string; footer?: string } | null;
  valid_until: string | null; created_at: string;
  requests: { clients: NonNullable<QuoteDocData["client"]> | null } | null;
  quote_lines: (DocLine & { position: number })[];
};

// Works with any Supabase client (admin session or service role).
// biome-ignore lint: loosely typed on purpose, the client generics differ per caller
export async function loadQuoteDocument(supabase: any, quoteId: string, byToken = false) {
  const q = supabase
    .from("quotes")
    .select(
      "id, number, status, vat_rate, intro_text, terms_text, document, valid_until, created_at, requests(clients(name, email, address, vat_number)), quote_lines(id, name, quantity, unit_price, position, atoms_snapshot)",
    );
  const [{ data: row }, { data: company }] = await Promise.all([
    (byToken ? q.eq("public_token", quoteId) : q.eq("id", quoteId)).maybeSingle() as Promise<{ data: Row | null }>,
    supabase
      .from("company_settings")
      .select("name, address, postal_code, city, vat_number, email, phone, accent_color")
      .maybeSingle(),
  ]);
  if (!row || !company) return null;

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
  };
  return { quote: { id: row.id, status: row.status }, doc };
}
