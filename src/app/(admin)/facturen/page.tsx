import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { inclVat, invoiceNumber, quoteNumber } from "@/lib/money";
import { isRealDate } from "@/lib/invoice-data";
import { InvoiceList, type InvoiceRow } from "./invoice-list";

type One<T> = T | T[] | null;
const one = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

type RequestInfo = { id: string; title: string; clients: One<{ name: string }> };

type Row = {
  id: string;
  number: number;
  percentage: number;
  amount_excl_vat: number | string;
  vat_rate: number | string;
  status: string;
  kind: string | null;
  sent_at: string | null;
  paid_at: string | null;
  created_at: string;
  document: { due_date?: string } | null;
  quotes: One<{ number: number; created_at: string; requests: One<RequestInfo> }>;
  projects: One<{ number: number; created_at: string; requests: One<RequestInfo> }>;
};

// Same default as the invoice document: 14 days after creation.
const DAY_MS = 86_400_000;
const TERMS_DAYS = 14;

const projectNumber = (n: number, createdAt: string) =>
  `PRJ-${new Date(createdAt).getFullYear()}-${String(n).padStart(4, "0")}`;

export default async function InvoicesPage() {
  const supabase = await createClient();
  // No inner join: a progress invoice has no quote, its client comes through the project.
  const { data, error } = await supabase
    .from("invoices")
    .select(
      "id, number, percentage, amount_excl_vat, vat_rate, status, kind, sent_at, paid_at, created_at, document, quotes(number, created_at, requests(id, title, clients(name))), projects(number, created_at, requests(id, title, clients(name)))",
    )
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();

  const rows: InvoiceRow[] = (data ?? []).map((r) => {
    const quote = one(r.quotes);
    const project = one(r.projects);
    const request = one(quote?.requests) ?? one(project?.requests);
    const totalIncl = inclVat(Number(r.amount_excl_vat), r.vat_rate);
    const dueDoc = r.document?.due_date;
    const dueDate =
      typeof dueDoc === "string" && isRealDate(dueDoc)
        ? dueDoc
        : new Date(new Date(r.created_at).getTime() + TERMS_DAYS * DAY_MS).toISOString().slice(0, 10);
    return {
      id: r.id,
      label: invoiceNumber(r.number, r.created_at),
      client: one(request?.clients)?.name ?? "",
      requestTitle: request?.title ?? "",
      quoteLabel: quote ? quoteNumber(quote.number, quote.created_at) : "",
      project: project ? projectNumber(project.number, project.created_at) : "",
      kind: r.kind === "vordering" ? "vordering" : "voorschot",
      percentage: Number(r.percentage),
      totalIncl,
      outstanding: r.status === "paid" ? 0 : totalIncl,
      status: r.status,
      createdAt: r.created_at,
      dueDate,
      sentAt: r.sent_at,
      paidAt: r.paid_at,
    };
  });

  return (
    <div className={ui.page}>
      <PageHeader
        title="Facturen"
        description="Voorschotfacturen na goedkeuring van een offerte en vorderingsfacturen uit een goedgekeurde vorderingsstaat."
      />

      {error && <p className={ui.error} role="alert">De facturen konden niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && rows.length === 0 && (
        <EmptyState
          title="Nog geen facturen"
          description="Zodra een klant een offerte goedkeurt, maakt de app een voorschotfactuur aan. Vorderingsfacturen verschijnen hier na goedkeuring van een vorderingsstaat."
        />
      )}

      {rows.length > 0 && (
        <Suspense>
          <InvoiceList rows={rows} />
        </Suspense>
      )}
    </div>
  );
}
