import { isMissingWorkTypes } from "@/lib/work-types";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { quoteNumber } from "@/lib/money";
import { NewRequestDialog } from "./new-request-dialog";
import { RequestList, type RequestRow } from "./request-list";

type Row = {
  id: string; title: string; status: string; created_at: string; work_types: string[];
  clients: { name: string; email: string } | null;
  quotes: { number: number; created_at: string }[];
};

export default async function RequestsPage() {
  const supabase = await createClient();
  const COLS = "id, title, status, created_at, clients(name, email), quotes(number, created_at)";
  let { data, error } = await supabase.from("requests").select(`${COLS}, work_types`).order("created_at", { ascending: false }).overrideTypes<Row[]>();
  // Before migration 20261209120000 the column is missing: load the list without it.
  if (isMissingWorkTypes(error)) ({ data, error } = await supabase.from("requests").select(COLS).order("created_at", { ascending: false }).overrideTypes<Row[]>());
  const rows: RequestRow[] = (data ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    createdAt: r.created_at,
    workTypes: (r.work_types ?? []) as string[],
    clientName: r.clients?.name ?? "",
    clientEmail: r.clients?.email ?? "",
    quotes: [...r.quotes].sort((a, b) => a.number - b.number).map((q) => quoteNumber(q.number, q.created_at)),
  }));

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
        <Suspense>
          <RequestList rows={rows} />
        </Suspense>
      )}
    </div>
  );
}
