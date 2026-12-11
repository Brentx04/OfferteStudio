import "server-only";
import { eur, inclVat, invoiceNumber, quoteExclBasis, quoteNumber, round2, structuredReference } from "@/lib/money";
import { getCompany } from "@/lib/company";
import { KIND_LABEL, periodLabel, projectNumber, type StatementKind } from "@/lib/progress";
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
  kind: "voorschot" | "vordering";
  // Null for a statement invoice (kind vordering): it hangs on a project, not on a quote.
  quoteId: string | null;
  // The reference shown on the document: the quote number, or the base quote of the project.
  quoteNumber: string;
  // Public invoice page token. Only quote invoices have one.
  publicToken: string | null;
  project: { id: string; label: string; name: string } | null;
  statement: { id: string; label: string; token: string; number: number; period: string } | null;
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
  document: InvoiceDocFields | null; status: InvoiceInfo["status"]; sent_at: string | null; created_at: string; quote_id: string | null;
  kind: "voorschot" | "vordering"; project_id: string | null; progress_statement_id: string | null;
  invoice_lines: { position: number; description: string; quantity: number | string | null; unit: string | null; unit_price: number | string | null; amount: number | string }[] | null;
  quotes: One<{
    id: string; number: number; created_at: string; public_token: string; vat_rate: number | string; total_excl_vat: number | string | null;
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
      // Statement invoices have no quote, so the quote join is only required when looking up by the public quote token.
      `id, number, percentage, amount_excl_vat, vat_rate, document, status, sent_at, created_at, quote_id, kind, project_id, progress_statement_id, invoice_lines(position, description, quantity, unit, unit_price, amount), quotes${by === "token" ? "!inner" : ""}(id, number, created_at, public_token, vat_rate, total_excl_vat, requests(clients(name, email, address, vat_number)), quote_lines(quantity, unit_price))`,
    );
  const [{ data: row }, company] = await Promise.all([
    (by === "id" ? q.eq("id", key) : q.eq("quotes.public_token", key)).maybeSingle() as Promise<{ data: Row | null }>,
    getCompany(),
  ]);
  if (!row) return null;

  const quote = one(row.quotes);
  const vordering = row.kind === "vordering";
  if (!quote && !vordering) return null;

  // Statement invoice: the client, base quote and statement come from the project.
  const ctx = vordering ? await loadProjectContext(supabase, row.project_id, row.progress_statement_id) : null;
  const client = vordering ? (ctx?.client ?? null) : one(one(quote!.requests)?.clients);

  const document = row.document ?? {};
  const pct = Number(row.percentage);
  const amountExcl = round2(Number(row.amount_excl_vat));
  const vatRate = Number(row.vat_rate);
  const vat = round2((amountExcl * vatRate) / 100);
  const incl = inclVat(amountExcl, vatRate);
  const number = invoiceNumber(row.number, row.created_at);
  const quoteNr = quote ? quoteNumber(quote.number, quote.created_at) : (ctx?.baseQuoteNumber ?? ctx?.project?.label ?? "");
  const dueOk = typeof document.due_date === "string" && isRealDate(document.due_date);
  const dueDate = dueOk ? document.due_date! : new Date(new Date(row.created_at).getTime() + DEFAULT_TERMS_DAYS * DAY_MS).toISOString().slice(0, 10);
  const reference = structuredReference(row.number);

  const invoice: InvoiceInfo = {
    id: row.id,
    number,
    status: row.status,
    kind: row.kind,
    quoteId: row.quote_id,
    quoteNumber: quoteNr,
    publicToken: quote?.public_token ?? null,
    project: ctx?.project ?? null,
    statement: ctx?.statement ?? null,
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
    intro:
      document.intro ??
      (vordering
        ? `Hierbij factureren we de uitgevoerde werken van ${ctx?.statement?.label ?? "de vorderingsstaat"}${ctx?.project ? ` voor project ${ctx.project.name}` : ""}.`
        : `Bedankt voor uw goedkeuring van offerte ${quoteNr}. Hierbij factureren we het afgesproken voorschot van ${pct}%.`),
    terms: document.terms ?? "Gelieve het bedrag te betalen voor de vervaldatum, met vermelding van de gestructureerde mededeling.",
    footer: document.footer ?? null,
    company,
    client,
    invoice: { dueDate, reference, quoteNumber: quoteNr, percentage: pct },
    lines: vordering
      ? [...(row.invoice_lines ?? [])]
          .sort((x, y) => x.position - y.position)
          .map((l, i) => ({
            id: `${row.id}-${i}`,
            name: l.description,
            quantity: l.quantity != null ? Number(l.quantity) : null,
            unit_price: l.unit_price != null ? Number(l.unit_price) : null,
            unit: l.unit,
            atoms_snapshot: [],
          }))
      : [
          {
            id: "voorschot",
            name: `Voorschot ${pct}% op offerte ${quoteNr}`,
            quantity: 1,
            unit_price: amountExcl,
            atoms_snapshot: [],
            note: `Totaal offerte excl. btw: ${eur.format(quote ? quoteExclBasis({ total_excl_vat: quote.total_excl_vat, vat_rate: quote.vat_rate, quote_lines: quote.quote_lines ?? [] }) : 0)}`,
          },
        ],
  };
  return { invoice, doc };
}

type ProjectContext = {
  client: NonNullable<DocClient> | null;
  baseQuoteNumber: string | null;
  project: { id: string; label: string; name: string } | null;
  statement: { id: string; label: string; token: string; number: number; period: string } | null;
};

// Project, client, base quote and statement of a statement invoice, in separate queries because the
// projects and quotes tables reference each other (no unambiguous embed).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely typed on purpose, the client generics differ per caller
async function loadProjectContext(supabase: any, projectId: string | null, statementId: string | null): Promise<ProjectContext> {
  const empty: ProjectContext = { client: null, baseQuoteNumber: null, project: null, statement: null };
  if (!projectId) return empty;
  const [{ data: project }, { data: st }] = await Promise.all([
    supabase.from("projects").select("id, number, name, created_at, base_quote_id, requests(clients(name, email, address, vat_number))").eq("id", projectId).maybeSingle(),
    statementId ? supabase.from("progress_statements").select("id, number, kind, period, public_token").eq("id", statementId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!project) return empty;
  const { data: base } = project.base_quote_id
    ? await supabase.from("quotes").select("number, created_at").eq("id", project.base_quote_id).maybeSingle()
    : { data: null };
  const statement = st as { id: string; number: number; kind: StatementKind; period: string; public_token: string } | null;
  return {
    client: one(one(project.requests as One<{ clients: One<NonNullable<DocClient>> }>)?.clients) ?? null,
    baseQuoteNumber: base ? quoteNumber(base.number, base.created_at) : null,
    project: { id: project.id, label: projectNumber(project.number, project.created_at), name: project.name },
    statement: statement ? { id: statement.id, token: statement.public_token, number: statement.number, period: statement.period, label: `vorderingsstaat ${statement.number} (${KIND_LABEL[statement.kind].toLowerCase()}, ${periodLabel(statement.period)})` } : null,
  };
}
