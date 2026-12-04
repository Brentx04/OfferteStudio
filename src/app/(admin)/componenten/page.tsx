import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { NewComponentDialog } from "./new-component-dialog";
import { DeleteButton } from "./delete-button";

const eur = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" });

type Atom = { id: string; name: string; sku: string | null; unit_price: number; quantity: number; position: number };
type Row = { id: string; name: string; description: string | null; category: string | null; atoms: Atom[] };

export default async function ComponentsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("components")
    .select("id, name, description, category, atoms(id, name, sku, unit_price, quantity, position)")
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();

  const rows = data ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 960 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 500 }}>Componenten</h1>
          <p style={{ color: "var(--text-secondary)", marginTop: 4 }}>
            Elk component bestaat uit atomen. Offertes worden opgebouwd uit componenten.
          </p>
        </div>
        <NewComponentDialog />
      </header>

      {error && <p style={{ color: "var(--danger)" }}>De componenten konden niet geladen worden.</p>}

      {!error && rows.length === 0 && (
        <EmptyState
          title="Nog geen componenten"
          description="Maak je eerste component aan met zijn atomen."
          action={<NewComponentDialog />}
        />
      )}

      {rows.map((c) => {
        const atoms = [...c.atoms].sort((a, b) => a.position - b.position);
        const total = atoms.reduce((s, a) => s + Number(a.unit_price) * Number(a.quantity), 0);
        return (
          <section
            key={c.id}
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 14,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 500 }}>{c.name}</h2>
                  {c.category && <Badge size="sm">{c.category}</Badge>}
                </div>
                {c.description && (
                  <p style={{ color: "var(--text-secondary)", marginTop: 4 }}>{c.description}</p>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <strong style={{ fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>{eur.format(total)}</strong>
                <DeleteButton id={c.id} name={c.name} />
              </div>
            </div>

            <table style={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr style={{ color: "var(--text-secondary)", textAlign: "left" }}>
                  <th style={{ fontWeight: 400, padding: "6px 0" }}>Atoom</th>
                  <th style={{ fontWeight: 400 }}>Artikelnr.</th>
                  <th style={{ fontWeight: 400, textAlign: "right" }}>Aantal</th>
                  <th style={{ fontWeight: 400, textAlign: "right" }}>Prijs</th>
                </tr>
              </thead>
              <tbody>
                {atoms.map((a) => (
                  <tr key={a.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "8px 0" }}>{a.name}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{a.sku ?? ""}</td>
                    <td style={{ textAlign: "right" }}>{Number(a.quantity)}</td>
                    <td style={{ textAlign: "right" }}>{eur.format(Number(a.unit_price))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
