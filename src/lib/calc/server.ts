import "server-only";
import {
  type CatalogComponent,
  type Category,
  type Cost,
  type Margins,
  ZERO_COST,
  componentCost,
  costColumns,
  quoteMargins,
  round2,
  salePrice,
} from "@/lib/pricing";

// Works with any Supabase client (admin session or service role).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely typed on purpose, the client generics differ per caller
type Db = any;

export type Catalog = { components: Map<string, CatalogComponent>; laborRate: number; defaults: Record<string, number> };

type AtomRow = { component_id: string; category: Category; quantity: number; unit_price: number | null; supplier_articles: { price: number } | { price: number }[] | null };
const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

/** Every row of a select, page by page: PostgREST returns at most 1000 rows per request. */
async function fetchAll<T>(make: () => { range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }> }): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw new Error(`Catalogus laden mislukt: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Splits ids into chunks so `.in()` filters stay within URL limits. */
const chunks = <T,>(xs: T[], size = 100): T[][] => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, i * size + size));

/** Loads every component with its atoms (and their supplier prices) and subcomponents. */
export async function loadCatalog(db: Db): Promise<Catalog> {
  const [comps, atoms, children, { data: settings }] = await Promise.all([
    fetchAll<{ id: string }>(() => db.from("components").select("id").order("id")),
    fetchAll<AtomRow>(() => db.from("atoms").select("component_id, category, quantity, unit_price, supplier_articles(price)").order("id")),
    fetchAll<{ parent_id: string; child_id: string; quantity: number }>(() =>
      db.from("component_children").select("parent_id, child_id, quantity, position").order("position").order("child_id"),
    ),
    db.from("company_settings").select("labor_rate, margin_materiaal, margin_arbeid, margin_onderaanneming, margin_materieel").maybeSingle(),
  ]);
  const components = new Map<string, CatalogComponent>();
  for (const c of (comps ?? []) as { id: string }[]) components.set(c.id, { id: c.id, atoms: [], children: [] });
  for (const a of (atoms ?? []) as AtomRow[]) {
    components.get(a.component_id)?.atoms.push({
      category: a.category,
      quantity: Number(a.quantity),
      unit_price: a.unit_price == null ? null : Number(a.unit_price),
      supplier_price: one(a.supplier_articles)?.price ?? null,
    });
  }
  for (const ch of (children ?? []) as { parent_id: string; child_id: string; quantity: number }[]) {
    components.get(ch.parent_id)?.children.push({ id: ch.child_id, quantity: Number(ch.quantity) });
  }
  const s = (settings ?? {}) as Record<string, number | string | null>;
  return {
    components,
    laborRate: Number(s.labor_rate ?? 42),
    defaults: {
      margin_materiaal: Number(s.margin_materiaal ?? 0),
      margin_arbeid: Number(s.margin_arbeid ?? 0),
      margin_onderaanneming: Number(s.margin_onderaanneming ?? 0),
      margin_materieel: Number(s.margin_materieel ?? 0),
    },
  };
}

export type PricedLineInput = {
  line_type: string;
  quantity: number | string | null;
  unit_price: number | string | null;
  component_id: string | null;
  sourcing: string | null;
  external_amount: number | string | null;
  supplier_articles?: { price: number | string } | { price: number | string }[] | null;
};

/**
 * Cost and sale price per unit of one quote line. Returns null for lines without a price
 * (titles, pro memorie, open lines). A free price is a sale price as entered, with no cost split.
 */
export function priceLine(line: PricedLineInput, catalog: Catalog, margins: Margins): { cost: Cost; unit_price: number } | null {
  if (line.sourcing === "extern") {
    if (line.external_amount == null) return null;
    const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const cost: Cost = { ...ZERO_COST, onderaanneming: Number(line.external_amount) / qty };
    return { cost, unit_price: salePrice(cost, margins) };
  }
  if (line.line_type === "component" && line.component_id) {
    const cost = componentCost(line.component_id, catalog.components, catalog.laborRate);
    return { cost, unit_price: salePrice(cost, margins) };
  }
  if (line.line_type === "leveranciersartikel") {
    const price = one(line.supplier_articles)?.price;
    if (price == null) return null;
    const cost: Cost = { ...ZERO_COST, materiaal: Number(price) };
    return { cost, unit_price: salePrice(cost, margins) };
  }
  if (line.line_type === "vrije_prijs" && line.unit_price != null) {
    return { cost: { ...ZERO_COST }, unit_price: Number(line.unit_price) };
  }
  return null;
}

const LINE_SELECT =
  "id, line_type, quantity, unit_price, component_id, sourcing, external_amount, cost_materiaal, cost_arbeid, cost_onderaanneming, cost_materieel, labor_hours, supplier_articles(price)";

/** Recalculates every priced line of a draft quote with the current catalogue and the quote's margins. */
export async function recalcQuote(db: Db, quoteId: string, catalog?: Catalog): Promise<{ updated: number }> {
  const { data: quote } = await db
    .from("quotes")
    .select("id, status, margin_materiaal, margin_arbeid, margin_onderaanneming, margin_materieel")
    .eq("id", quoteId)
    .maybeSingle();
  if (!quote || quote.status !== "draft") return { updated: 0 };
  const cat = catalog ?? (await loadCatalog(db));
  const margins = quoteMargins(quote, cat.defaults);
  const { data: lines } = await db.from("quote_lines").select(LINE_SELECT).eq("quote_id", quoteId);

  type Update = { id: string; next: Record<string, number> };
  const updates: Update[] = [];
  for (const l of (lines ?? []) as (PricedLineInput & { id: string } & Record<string, unknown>)[]) {
    const p = priceLine(l, cat, margins);
    if (!p) continue;
    const next = { ...costColumns(p.cost), unit_price: round2(p.unit_price) };
    const same =
      Number(l.unit_price) === next.unit_price &&
      Number(l.cost_materiaal) === next.cost_materiaal &&
      Number(l.cost_arbeid) === next.cost_arbeid &&
      Number(l.cost_onderaanneming) === next.cost_onderaanneming &&
      Number(l.cost_materieel) === next.cost_materieel;
    if (!same) updates.push({ id: l.id, next });
  }

  if (!updates.length) return { updated: 0 };
  // The quote may have been sent while we computed: re-check right before writing.
  const { data: still } = await db.from("quotes").select("status").eq("id", quoteId).maybeSingle();
  if (still?.status !== "draft") return { updated: 0 };
  await Promise.all(updates.map((u) => db.from("quote_lines").update(u.next).eq("id", u.id)));
  return { updated: updates.length };
}

/**
 * After a price change: recalculates the draft quotes that use the changed components (directly
 * or as a subcomponent) or supplier articles. Sent quotes keep their prices.
 */
export async function recalcAffectedDrafts(
  db: Db,
  changed: { componentIds?: string[]; supplierArticleIds?: string[] },
): Promise<{ quotes: number; lines: number }> {
  // Every `.in()` runs in chunks of 100 ids (URL length) and fails loudly instead of skipping quotes.
  const select = async <T,>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
    const out: T[] = [];
    for (const chunk of chunks(ids)) {
      const { data, error } = await run(chunk);
      if (error) throw new Error(`Herberekenen mislukt: ${error.message}`);
      out.push(...(data ?? []));
    }
    return out;
  };
  const addParents = async (set: Set<string>) => {
    const parents = await select<{ parent_id: string }>([...set], (c) => db.from("component_children").select("parent_id").in("child_id", c));
    for (const p of parents) set.add(p.parent_id);
  };

  const componentIds = new Set(changed.componentIds ?? []);
  const articleIds = [...new Set(changed.supplierArticleIds ?? [])];
  if (articleIds.length) {
    const viaAtoms = await select<{ component_id: string }>(articleIds, (c) => db.from("atoms").select("component_id").in("supplier_article_id", c));
    for (const a of viaAtoms) componentIds.add(a.component_id);
  }
  // A parent whose subcomponent changed is affected too (nesting is at most two levels).
  if (componentIds.size) await addParents(componentIds);

  const quoteIds = new Set<string>();
  const drafts = (col: string) => (c: string[]) =>
    db.from("quote_lines").select("quote_id, quotes!inner(status)").in(col, c).eq("quotes.status", "draft");
  for (const r of await select<{ quote_id: string }>([...componentIds], drafts("component_id"))) quoteIds.add(r.quote_id);
  for (const r of await select<{ quote_id: string }>(articleIds, drafts("supplier_article_id"))) quoteIds.add(r.quote_id);
  if (!quoteIds.size) return { quotes: 0, lines: 0 };
  const catalog = await loadCatalog(db);
  let lines = 0;
  for (const id of quoteIds) lines += (await recalcQuote(db, id, catalog)).updated;
  return { quotes: quoteIds.size, lines };
}
