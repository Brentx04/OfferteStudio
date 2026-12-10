import { createClient } from "@/lib/supabase/server";
import { loadCatalog } from "@/lib/calc/server";
import { atomUnitCost, componentCost, costTotal, quoteMargins, salePrice, type Category } from "@/lib/pricing";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { NewComponentDialog } from "./new-component-dialog";
import { ComponentList, type ComponentListRow } from "./component-list";

type Atom = {
  id: string; name: string; sku: string | null; unit_price: number; quantity: number; position: number;
  category: Category; unit: string; manufacturer: string | null;
  supplier_articles: { price: number } | { price: number }[] | null;
};
type Row = { id: string; name: string; description: string | null; category: string | null; catalog_group: "appartementen" | "industrie" | null; atoms: Atom[] };

const first = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

export default async function ComponentsPage() {
  const supabase = await createClient();
  const [{ data, error }, catalog] = await Promise.all([
    supabase
      .from("components")
      .select("id, name, description, category, catalog_group, atoms(id, name, sku, unit_price, quantity, position, category, unit, manufacturer, supplier_articles(price))")
      .order("created_at", { ascending: false })
      .overrideTypes<Row[]>(),
    loadCatalog(supabase),
  ]);

  const rows = data ?? [];
  const names = new Map(rows.map((c) => [c.id, c.name]));
  const margins = quoteMargins({}, catalog.defaults);

  const list: ComponentListRow[] = rows.map((c) => {
    const atoms = [...c.atoms]
      .sort((a, b) => a.position - b.position)
      .map((a) => {
        const unitCost = atomUnitCost(
          { category: a.category, quantity: Number(a.quantity), unit_price: Number(a.unit_price), supplier_price: first(a.supplier_articles)?.price ?? null },
          catalog.laborRate,
        );
        return {
          id: a.id,
          name: a.name,
          sku: a.sku,
          category: a.category,
          manufacturer: a.manufacturer,
          unit: a.unit,
          quantity: Number(a.quantity),
          unitCost,
          lineCost: unitCost * Number(a.quantity),
        };
      });
    const cost = componentCost(c.id, catalog.components, catalog.laborRate);
    const children = (catalog.components.get(c.id)?.children ?? []).map((ch) => ({ name: names.get(ch.id) ?? "Onbekend component", quantity: ch.quantity }));
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      category: c.category,
      group: c.catalog_group,
      cost: costTotal(cost),
      sale: salePrice(cost, margins),
      hours: cost.hours,
      children,
      atoms,
    };
  });

  return (
    <div className={ui.page}>
      <PageHeader
        title="Componenten"
        description="Wat je op een offerte kunt zetten. Elk component bestaat uit atomen met een eigen kostprijs, en eventueel uit andere componenten."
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
