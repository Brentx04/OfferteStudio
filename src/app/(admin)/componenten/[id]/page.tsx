import { notFound } from "next/navigation";
import { Badge } from "@/components/arc/badge/badge";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { loadCatalog } from "@/lib/calc/server";
import { componentCost, quoteMargins } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import { DeleteButton } from "../delete-button";
import { ComponentEditor, type CatalogOption, type EditorAtom } from "./component-editor";

type ArticleRow = {
  id: string; supplier_id: string; article_number: string; price: number; price_date: string;
  suppliers: { name: string } | { name: string }[] | null;
};
type AtomRow = {
  name: string; sku: string | null; unit_price: number; quantity: number; position: number;
  category: EditorAtom["category"]; unit: string; manufacturer: string | null; supplier_article_id: string | null;
  supplier_articles: ArticleRow | ArticleRow[] | null;
};
type Row = {
  id: string; name: string; description: string | null; category: string | null;
  catalog_group: "appartementen" | "industrie" | null; atoms: AtomRow[];
};

const first = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
const GROUP_LABEL = { appartementen: "Appartementen", industrie: "Industrie" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ComponentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  const [{ data: row }, { data: all }, catalog] = await Promise.all([
    supabase
      .from("components")
      .select(
        "id, name, description, category, catalog_group, atoms(name, sku, unit_price, quantity, position, category, unit, manufacturer, supplier_article_id, supplier_articles(id, supplier_id, article_number, price, price_date, suppliers(name)))",
      )
      .eq("id", id)
      .maybeSingle<Row>(),
    supabase.from("components").select("id, name, category").order("name"),
    loadCatalog(supabase),
  ]);
  if (!row) notFound();

  const atoms: EditorAtom[] = [...row.atoms]
    .sort((a, b) => a.position - b.position)
    .map((a) => {
      const art = first(a.supplier_articles);
      return {
        category: a.category,
        name: a.name,
        sku: a.sku ?? "",
        quantity: String(Number(a.quantity)).replace(".", ","),
        unit: a.unit,
        price: art || Number(a.unit_price) === 0 ? "" : String(Number(a.unit_price)).replace(".", ","),
        manufacturer: a.manufacturer ?? "",
        article: art
          ? { id: art.id, supplierId: art.supplier_id, supplierName: first(art.suppliers)?.name ?? "", articleNumber: art.article_number, price: Number(art.price), priceDate: art.price_date }
          : null,
      };
    });

  const children = (catalog.components.get(id)?.children ?? []).map((c) => ({ childId: c.id, quantity: String(c.quantity).replace(".", ",") }));
  const childIds = new Set<string>();
  for (const comp of catalog.components.values()) for (const ch of comp.children) childIds.add(ch.id);

  const options: CatalogOption[] = ((all ?? []) as { id: string; name: string; category: string | null }[])
    .filter((c) => c.id !== id)
    .map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      hasChildren: (catalog.components.get(c.id)?.children.length ?? 0) > 0,
      cost: componentCost(c.id, catalog.components, catalog.laborRate),
    }));

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: "/componenten", label: "Componenten" }}
        title={row.name}
        badge={row.catalog_group ? <Badge size="sm" tone="info">{GROUP_LABEL[row.catalog_group]}</Badge> : undefined}
        description="Prijswijzigingen herberekenen de offertes in opmaak. Verstuurde offertes behouden hun prijs."
        action={<DeleteButton id={row.id} name={row.name} redirectTo="/componenten" />}
      />
      <ComponentEditor
        componentId={row.id}
        initial={{ name: row.name, description: row.description ?? "", category: row.category ?? "", group: row.catalog_group }}
        atoms={atoms}
        subcomponents={children}
        options={options}
        isChild={childIds.has(id)}
        laborRate={catalog.laborRate}
        margins={quoteMargins({}, catalog.defaults)}
      />
    </div>
  );
}
