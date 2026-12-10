import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { quoteNumber, round2 } from "@/lib/money";
import { QuoteList, type QuoteRow } from "./quote-list";

type One<T> = T | T[] | null;
const one = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

type Row = {
  id: string;
  number: number;
  version: number | null;
  kind: string | null;
  status: string;
  created_at: string;
  sent_at: string | null;
  created_by: string | null;
  total_excl_vat: number | string | null;
  requests: One<{ title: string; clients: One<{ name: string }> }>;
  projects: One<{ number: number; created_at: string }>;
  quote_lines: { quantity: number | string | null; unit_price: number | string | null }[] | null;
};

const projectNumber = (n: number, createdAt: string) =>
  `PRJ-${new Date(createdAt).getFullYear()}-${String(n).padStart(4, "0")}`;

// Looks up the e-mail of the creators on this page only, nothing else of the user is read.
async function creatorEmails(ids: string[]): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  if (ids.length === 0) return emails;
  try {
    const admin = createAdminClient();
    const results = await Promise.all(ids.map((id) => admin.auth.admin.getUserById(id)));
    results.forEach((res, i) => {
      const email = res.data.user?.email;
      if (email) emails.set(ids[i], email);
    });
  } catch {
    // Without the service role key the column simply shows a dash.
  }
  return emails;
}

export default async function QuotesPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotes")
    .select(
      "id, number, version, kind, status, created_at, sent_at, created_by, total_excl_vat, requests(title, clients(name)), projects!project_id(number, created_at), quote_lines(quantity, unit_price)",
    )
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();

  const list = data ?? [];
  const creatorIds = [...new Set(list.map((r) => r.created_by).filter((id): id is string => !!id))];
  const emails = await creatorEmails(creatorIds);

  const rows: QuoteRow[] = list.map((r) => {
    const request = one(r.requests);
    const project = one(r.projects);
    const computed = round2((r.quote_lines ?? []).reduce((sum, l) => sum + Number(l.quantity ?? 0) * Number(l.unit_price ?? 0), 0));
    return {
      id: r.id,
      label: quoteNumber(r.number, r.created_at),
      version: r.version ?? 1,
      client: one(request?.clients)?.name ?? "",
      title: request?.title ?? "",
      project: project ? projectNumber(project.number, project.created_at) : "",
      kind: r.kind === "meerwerk" ? "meerwerk" : "basis",
      amountExcl: r.total_excl_vat != null ? Number(r.total_excl_vat) : computed,
      status: r.status,
      createdAt: r.created_at,
      sentAt: r.sent_at,
      employee: r.created_by ? (emails.get(r.created_by) ?? "") : "",
    };
  });

  return (
    <div className={ui.page}>
      <PageHeader title="Offertes" description="Alle offertes, ook oudere versies en meerwerk, met hun status en bedrag." />

      {error && <p className={ui.error} role="alert">De offertes konden niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && rows.length === 0 && (
        <EmptyState title="Nog geen offertes" description="Maak een offerte vanuit een aanvraag, dan verschijnt ze hier." />
      )}

      {rows.length > 0 && (
        <Suspense>
          <QuoteList rows={rows} />
        </Suspense>
      )}
    </div>
  );
}
