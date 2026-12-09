import { lineTotal, round2 } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { NewComponentDialog } from "./new-component-dialog";
import { ComponentList, type ComponentListRow } from "./component-list";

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
  const list: ComponentListRow[] = rows.map((c) => {
    const atoms = [...c.atoms]
      .sort((a, b) => a.position - b.position)
      .map((a) => ({ id: a.id, name: a.name, sku: a.sku, unitPrice: Number(a.unit_price), quantity: Number(a.quantity) }));
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      category: c.category,
      total: round2(atoms.reduce((sum, a) => sum + lineTotal({ quantity: a.quantity, unit_price: a.unitPrice }), 0)),
      atoms,
    };
  });

  return (
    <div className={ui.page}>
      <PageHeader
        title="Componenten"
        description="Wat je op een offerte kunt zetten. Elk component bestaat uit atomen met een eigen prijs."
        action={rows.length > 0 ? <NewComponentDialog /> : undefined}
      />

      {error && <p className={ui.error} role="alert">De componenten konden niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}

      {!error && rows.length === 0 && (
        <EmptyState
          title="Nog geen componenten"
          description="Maak je eerste component aan, bijvoorbeeld een stopcontact met zijn atomen."
          action={<NewComponentDialog />}
        />
      )}

      {!error && rows.length > 0 && <ComponentList rows={list} />}
    </div>
  );
}
