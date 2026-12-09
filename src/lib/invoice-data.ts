import "server-only";
import { eur, inclVat, invoiceNumber, quoteNumber, quoteTotals, round2, structuredReference } from "@/lib/money";
import { getCompany } from "@/lib/company";
import type { DocClient, QuoteDocData } from "@/components/document/quote-document";

// True only for a real calendar date in YYYY-MM-DD form (rejects 2026-02-31).
export function isRealDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(d + "T00:00:00Z");
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

export type InvoiceDocFields = { title?: string; intro?: string; terms?: string; footer?: string; due_date?: string };

export type InvoiceInfo = {
  id: string;
  number: string;
  status: "created" | "sent" | "paid";
  quoteId: string;
  quoteNumber: string;
  publicToken: string;
  percentage: number;
  amountExcl: number;
  vatRate: number;
  vat: number;
  incl: number;
  dueDate: string;
  reference: string;
  client: { name: string; email: string } | null;
  document: InvoiceDocFields;
  createdAt: string;
  sentAt: string | null;
};

type One<T> = T | T[] | null;
const one = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

type Row = {
  id: string; number: number; percentage: number | string; amount_excl_vat: number | string; vat_rate: number | string;
  document: InvoiceDocFields | null; status: InvoiceInfo["status"]; sent_at: string | null; created_at: string; quote_id: string;
  quotes: One<{
    id: string; number: number; created_at: string; public_token: string;
    requests: One<{ clients: One<NonNullable<DocClient>> }>;
    quote_lines: { quantity: number | string; unit_price: number | string }[] | null;
  }>;
};

const DAY_MS = 86_400_000;
const DEFAULT_TERMS_DAYS = 14;

// Works with any Supabase client (admin session or service role).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely typed on purpose, the client generics differ per caller
export async function loadInvoiceDocument(supabase: any, key: string, by: "id" | "token"): Promise<{ invoice: InvoiceInfo; doc: QuoteDocData } | null> {
  const q = supabase
    .from("invoices")
    .select(
      "id, number, percentage, amount_excl_vat, vat_rate, document, status, sent_at, created_at, quote_id, quotes!inner(id, number, created_at, public_token, requests(clients(name, email, address, vat_number)), quote_lines(quantity, unit_price))",
    );
  const [{ data: row }, company] = await Promise.all([
    (by === "id" ? q.eq("id", key) : q.eq("quotes.public_token", key)).maybeSingle() as Promise<{ data: Row | null }>,
    getCompany(),
  ]);
  if (!row) return null;

  const quote = one(row.quotes);
  if (!quote) return null;
  const client = one(one(quote.requests)?.clients);

  const document = row.document ?? {};
  const pct = Number(row.percentage);
  const amountExcl = round2(Number(row.amount_excl_vat));
  const vatRate = Number(row.vat_rate);
  const vat = round2((amountExcl * vatRate) / 100);
  const incl = inclVat(amountExcl, vatRate);
  const number = invoiceNumber(row.number, row.created_at);
  const quoteNr = quoteNumber(quote.number, quote.created_at);
  const dueOk = typeof document.due_date === "string" && isRealDate(document.due_date);
  const dueDate = dueOk ? document.due_date! : new Date(new Date(row.created_at).getTime() + DEFAULT_TERMS_DAYS * DAY_MS).toISOString().slice(0, 10);
  const reference = structuredReference(row.number);

  const invoice: InvoiceInfo = {
    id: row.id,
    number,
    status: row.status,
    quoteId: row.quote_id,
    quoteNumber: quoteNr,
    publicToken: quote.public_token,
    percentage: pct,
    amountExcl,
    vatRate,
    vat,
    incl,
    dueDate,
    reference,
    client: client ? { name: client.name, email: client.email } : null,
    document,
    createdAt: row.created_at,
    sentAt: row.sent_at,
  };

  const doc: QuoteDocData = {
    kind: "invoice",
    number,
    date: row.created_at,
    validUntil: null,
    vatRate,
    title: document.title || "Factuur",
    intro: document.intro ?? `Bedankt voor uw goedkeuring van offerte ${quoteNr}. Hierbij factureren we het afgesproken voorschot van ${pct}%.`,
    terms: document.terms ?? "Gelieve het bedrag te betalen voor de vervaldatum, met vermelding van de gestructureerde mededeling.",
    footer: document.footer ?? null,
    company,
    client,
    invoice: { dueDate, reference, quoteNumber: quoteNr, percentage: pct },
    lines: [
      {
        id: "voorschot",
        name: `Voorschot ${pct}% op offerte ${quoteNr}`,
        quantity: 1,
        unit_price: amountExcl,
        atoms_snapshot: [],
        note: `Totaal offerte excl. btw: ${eur.format(quoteTotals(quote.quote_lines ?? [], vatRate).excl)}`,
      },
    ],
  };
  return { invoice, doc };
}
