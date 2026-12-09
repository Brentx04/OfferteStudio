import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { inclVat, invoiceNumber, quoteNumber } from "@/lib/money";
import { InvoiceList, type InvoiceRow } from "./invoice-list";

type Row = {
  id: string;
  number: number;
  percentage: number;
  amount_excl_vat: number | string;
  vat_rate: number | string;
  status: string;
  sent_at: string | null;
  created_at: string;
  quotes: {
    number: number;
    created_at: string;
    requests: { id: string; title: string; clients: { name: string } | null } | null;
  } | null;
};

export default async function InvoicesPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("id, number, percentage, amount_excl_vat, vat_rate, status, sent_at, created_at, quotes(number, created_at, requests(id, title, clients(name)))")
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();

  const rows: InvoiceRow[] = (data ?? []).map((r) => ({
    id: r.id,
    label: invoiceNumber(r.number, r.created_at),
    client: r.quotes?.requests?.clients?.name ?? "",
    requestTitle: r.quotes?.requests?.title ?? "",
    quoteLabel: r.quotes ? quoteNumber(r.quotes.number, r.quotes.created_at) : "",
    percentage: Number(r.percentage),
    totalIncl: inclVat(Number(r.amount_excl_vat), r.vat_rate),
    status: r.status,
    createdAt: r.created_at,
    sentAt: r.sent_at,
  }));

  return (
    <div className={ui.page}>
      <PageHeader
        title="Facturen"
        description="Voorschotfacturen die automatisch aangemaakt worden wanneer een klant een offerte goedkeurt."
      />

      {error && <p className={ui.error} role="alert">De facturen konden niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && rows.length === 0 && (
        <EmptyState title="Nog geen facturen" description="Zodra een klant een offerte goedkeurt, maakt de app een voorschotfactuur van 10% aan." />
      )}

      {rows.length > 0 && (
        <Suspense>
          <InvoiceList rows={rows} />
        </Suspense>
      )}
    </div>
  );
}
