import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getAdapter } from "@/lib/suppliers";
import ui from "@/components/ui/ui.module.css";
import { ArticleList, type SupplierView } from "./article-list";

type SupplierRow = { id: string; code: string; name: string; adapter: string };
type ArticleRow = { id: string; supplier_id: string; article_number: string; description: string; manufacturer: string | null; unit: string; price: number; price_date: string };

const PAGE = 1000;
// PostgREST caps a response at 1000 rows, so larger tables are read page by page.
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<{ rows: T[]; failed: boolean }> {
  const rows: T[] = [];
  for (let from = 0; from < 20000; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return { rows, failed: true };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) break;
  }
  return { rows, failed: false };
}

export default async function SuppliersPage() {
  const supabase = await createClient();
  const [{ data: suppliers, error }, articles, atoms] = await Promise.all([
    supabase.from("suppliers").select("id, code, name, adapter").order("name").overrideTypes<SupplierRow[]>(),
    readAll<ArticleRow>((from, to) =>
      supabase.from("supplier_articles").select("id, supplier_id, article_number, description, manufacturer, unit, price, price_date").order("article_number").range(from, to).overrideTypes<ArticleRow[]>()),
    readAll<{ supplier_article_id: string; component_id: string }>((from, to) =>
      supabase.from("atoms").select("supplier_article_id, component_id").not("supplier_article_id", "is", null).order("id").range(from, to).overrideTypes<{ supplier_article_id: string; component_id: string }[]>()),
  ]);

  const usage = new Map<string, Set<string>>();
  for (const a of atoms.rows) {
    const set = usage.get(a.supplier_article_id) ?? new Set<string>();
    set.add(a.component_id);
    usage.set(a.supplier_article_id, set);
  }

  const views: SupplierView[] = [...(suppliers ?? [])]
    // Cebeo is the first supplier.
    .sort((a, b) => Number(b.code === "CEBEO") - Number(a.code === "CEBEO") || a.name.localeCompare(b.name, "nl"))
    .map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      configured: getAdapter(s).isConfigured(),
      remote: s.adapter !== "import",
      articles: articles.rows
        .filter((a) => a.supplier_id === s.id)
        .map((a) => ({
          id: a.id,
          number: a.article_number,
          description: a.description,
          manufacturer: a.manufacturer,
          unit: a.unit,
          price: Number(a.price),
          priceDate: a.price_date,
          components: usage.get(a.id)?.size ?? 0,
        })),
    }));

  return (
    <div className={ui.page}>
      <PageHeader title="Leveranciers" description="De artikels en netto-inkoopprijzen van je leveranciers. Componenten en offertes rekenen met deze prijzen." />
      {(error || articles.failed) && <p className={ui.error} role="alert">De leveranciersartikels konden niet (volledig) geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && views.length === 0 && <EmptyState title="Nog geen leveranciers" description="Er is nog geen leverancier aangemaakt." />}
      {views.length > 0 && <ArticleList suppliers={views} />}
    </div>
  );
}
