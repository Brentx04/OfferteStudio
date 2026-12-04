import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { statusLabel, statusTone } from "@/lib/pipeline";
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
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 960 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 500 }}>Aanvragen</h1>
          <p style={{ color: "var(--text-secondary)", marginTop: 4 }}>
            Elke aanvraag krijgt later een plek in de kanbanpipeline.
          </p>
        </div>
        <NewRequestDialog />
      </header>

      {error && <p style={{ color: "var(--danger)" }}>De aanvragen konden niet geladen worden.</p>}
      {!error && rows.length === 0 && (
        <EmptyState title="Nog geen aanvragen" description="Voeg een aanvraag toe om een offerte te maken." action={<NewRequestDialog />} />
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {rows.map((r) => (
          <Link
            key={r.id}
            href={`/aanvragen/${r.id}`}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 16,
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 14,
              padding: "16px 20px",
            }}
          >
            <div>
              <div style={{ fontWeight: 500 }}>{r.title}</div>
              <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
                {r.clients?.name} · {r.clients?.email}
              </div>
            </div>
            <Badge tone={statusTone(r.status)}>{statusLabel(r.status)}</Badge>
          </Link>
        ))}
      </div>
    </div>
  );
}
