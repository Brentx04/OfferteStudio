import "server-only";
import { round2 } from "@/lib/money";
import { projectNumber, quoteExclTotal } from "@/lib/progress";

type One<T> = T | T[] | null;
const one = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export type ProjectQuote = {
  id: string;
  number: number;
  createdAt: string;
  kind: "basis" | "meerwerk";
  status: string;
  excl: number;
};

export type ProjectInvoice = {
  id: string;
  number: number;
  createdAt: string;
  kind: string;
  status: string;
  excl: number;
  vatRate: number;
};

export type ProjectSummary = {
  id: string;
  number: string;
  name: string;
  status: string;
  createdAt: string;
  requestId: string;
  client: string;
  baseQuoteId: string | null;
  quotes: ProjectQuote[];
  invoices: ProjectInvoice[];
  offered: number;
  invoiced: number;
};

type ProjectRow = {
  id: string; number: number; name: string; status: string; created_at: string; request_id: string; base_quote_id: string | null;
  requests: One<{ clients: One<{ name: string }> }>;
};
type QuoteRow = {
  id: string; number: number; created_at: string; kind: "basis" | "meerwerk"; status: string; project_id: string;
  total_excl_vat: number | string | null; vat_rate: number | string;
  quote_lines: { quantity: number | string | null; unit_price: number | string | null }[] | null;
};
type InvoiceRow = {
  id: string; number: number; created_at: string; kind: string; status: string; amount_excl_vat: number | string; vat_rate: number | string;
  quote_id: string | null; project_id: string | null;
};

// Works with the admin session client. Loads projects with their quotes and invoices in three queries.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client generics differ per caller
export async function loadProjects(supabase: any, projectId?: string): Promise<ProjectSummary[]> {
  let pq = supabase
    .from("projects")
    .select("id, number, name, status, created_at, request_id, base_quote_id, requests(clients(name))")
    .order("created_at", { ascending: false });
  if (projectId) pq = pq.eq("id", projectId);
  const { data: projects } = (await pq) as { data: ProjectRow[] | null };
  if (!projects?.length) return [];
  const ids = projects.map((p) => p.id);

  const { data: quotes } = (await supabase
    .from("quotes")
    .select("id, number, created_at, kind, status, project_id, vat_rate, total_excl_vat, quote_lines(quantity, unit_price)")
    .in("project_id", ids)
    .order("number")) as { data: QuoteRow[] | null };

  // Invoices of the project: the 10% advance (linked through its quote) and the statement invoices.
  const quoteIds = (quotes ?? []).map((q) => q.id);
  const filter = [`project_id.in.(${ids.join(",")})`, quoteIds.length ? `quote_id.in.(${quoteIds.join(",")})` : null].filter(Boolean).join(",");
  const { data: invoices } = (await supabase
    .from("invoices")
    .select("id, number, created_at, kind, status, amount_excl_vat, vat_rate, quote_id, project_id")
    .or(filter)
    .order("number")) as { data: InvoiceRow[] | null };

  const projectOfQuote = new Map((quotes ?? []).map((q) => [q.id, q.project_id]));

  return projects.map((p) => {
    const pq2: ProjectQuote[] = (quotes ?? [])
      .filter((q) => q.project_id === p.id)
      .map((q) => ({ id: q.id, number: q.number, createdAt: q.created_at, kind: q.kind, status: q.status, excl: quoteExclTotal(q) }));
    const pi: ProjectInvoice[] = (invoices ?? [])
      .filter((i) => i.project_id === p.id || (i.quote_id != null && projectOfQuote.get(i.quote_id) === p.id))
      .map((i) => ({ id: i.id, number: i.number, createdAt: i.created_at, kind: i.kind, status: i.status, excl: round2(Number(i.amount_excl_vat)), vatRate: Number(i.vat_rate) }));
    return {
      id: p.id,
      number: projectNumber(p.number, p.created_at),
      name: p.name,
      status: p.status,
      createdAt: p.created_at,
      requestId: p.request_id,
      client: one(one(p.requests)?.clients)?.name ?? "",
      baseQuoteId: p.base_quote_id,
      quotes: pq2,
      invoices: pi,
      offered: round2(pq2.filter((q) => q.status === "approved").reduce((s, q) => s + q.excl, 0)),
      invoiced: round2(pi.reduce((s, i) => s + i.excl, 0)),
    };
  });
}
