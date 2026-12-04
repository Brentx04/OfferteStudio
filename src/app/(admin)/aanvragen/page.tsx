import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { RequestStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { NewRequestDialog } from "./new-request-dialog";

type Row = { id: string; title: string; status: string; created_at: string; clients: { name: string; email: string } | null };

export default async function RequestsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("requests")
    .select("id, title, status, created_at, clients(name, email)")
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();
  const rows = data ?? [];

  return (
    <div className={ui.page}>
      <PageHeader
        title="Aanvragen"
        description="Alle aanvragen van klanten. Open een aanvraag om er een offerte voor te maken."
        action={rows.length > 0 ? <NewRequestDialog /> : undefined}
      />

      {error && <p className={ui.error} role="alert">De aanvragen konden niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && rows.length === 0 && (
        <EmptyState title="Nog geen aanvragen" description="Voeg een aanvraag toe om er een offerte voor te maken." action={<NewRequestDialog />} />
      )}

      {rows.length > 0 && (
        <div className={ui.group}>
          {rows.map((r) => (
            <Link key={r.id} href={`/aanvragen/${r.id}`} className={ui.rowLink}>
              <div className={ui.rowMain}>
                <span className={ui.rowTitle}>{r.title}</span>
                <span className={ui.rowMeta}>
                  {r.clients?.name} · {r.clients?.email}
                </span>
              </div>
              <div className={ui.rowEnd}>
                <RequestStatusBadge status={r.status} />
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
