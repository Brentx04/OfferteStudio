import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { InvoiceStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { eur, invoiceNumber, quoteNumber, round2 } from "@/lib/money";

type Row = {
  id: string;
  number: number;
  percentage: number;
  amount_excl_vat: number | string;
  vat_rate: number | string;
  status: string;
  created_at: string;
  quotes: {
    number: number;
    created_at: string;
    requests: { title: string; clients: { name: string } | null } | null;
  } | null;
};

const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", year: "numeric" });

export default async function InvoicesPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("id, number, percentage, amount_excl_vat, vat_rate, status, created_at, quotes(number, created_at, requests(title, clients(name)))")
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();
  const rows = data ?? [];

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
        <div className={ui.group}>
          {rows.map((r) => (
            <Link key={r.id} href={`/facturen/${r.id}`} className={ui.rowLink}>
              <div className={ui.rowMain}>
                <span className={ui.rowTitle}>
                  {[invoiceNumber(r.number, r.created_at), r.quotes?.requests?.clients?.name].filter(Boolean).join(" · ")}
                </span>
                <span className={ui.rowMeta}>
                  {[
                    `Voorschot ${Number(r.percentage)}%${r.quotes ? ` op ${quoteNumber(r.quotes.number, r.quotes.created_at)}` : ""}`,
                    dateFmt.format(new Date(r.created_at)),
                  ].join(" · ")}
                </span>
              </div>
              <div className={ui.rowEnd}>
                <span className={ui.num}>{eur.format(round2(Number(r.amount_excl_vat) * (1 + Number(r.vat_rate) / 100)))}</span>
                <InvoiceStatusBadge status={r.status} />
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
