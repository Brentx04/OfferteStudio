// Pricing: cost price per category from atoms (and nested components), sale price through the
// margins per category, and the rounding of the quote total. Pure functions, shared by the
// calculation screen, the recalculation after a price change and the quote document.

export const CATEGORIES = ["materiaal", "arbeid", "onderaanneming", "materieel"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  materiaal: "Materiaal",
  arbeid: "Arbeid",
  onderaanneming: "Onderaanneming",
  materieel: "Materieel",
};

export type Margins = Record<Category, number>; // percentages, e.g. 25 = 25%

/** Cost price per unit, split by category, plus labour hours per unit. */
export type Cost = Record<Category, number> & { hours: number };

export const ZERO_COST: Cost = { materiaal: 0, arbeid: 0, onderaanneming: 0, materieel: 0, hours: 0 };

export type CatalogAtom = {
  category: Category;
  quantity: number; // for a labour atom: hours
  unit_price: number | null; // own cost price per unit
  supplier_price?: number | null; // price of the linked supplier article, wins over unit_price
};

export type CatalogComponent = {
  id: string;
  atoms: CatalogAtom[];
  children: { id: string; quantity: number }[];
};

const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Cost price of one atom unit: the supplier article price, else its own price; labour without a price uses the hourly rate. */
export function atomUnitCost(a: CatalogAtom, laborRate: number): number {
  if (a.supplier_price != null) return Number(a.supplier_price);
  if (a.unit_price != null && Number(a.unit_price) > 0) return Number(a.unit_price);
  return a.category === "arbeid" ? laborRate : 0;
}

export function addCost(a: Cost, b: Cost, factor = 1): Cost {
  return {
    materiaal: r4(a.materiaal + b.materiaal * factor),
    arbeid: r4(a.arbeid + b.arbeid * factor),
    onderaanneming: r4(a.onderaanneming + b.onderaanneming * factor),
    materieel: r4(a.materieel + b.materieel * factor),
    hours: r4(a.hours + b.hours * factor),
  };
}

/**
 * Cost price per unit of a component: its atoms plus its subcomponents times their quantity.
 * Nesting is at most two levels (the database enforces it); `seen` guards against loops anyway.
 */
export function componentCost(
  id: string,
  catalog: Map<string, CatalogComponent>,
  laborRate: number,
  seen: Set<string> = new Set(),
): Cost {
  const c = catalog.get(id);
  if (!c || seen.has(id)) return { ...ZERO_COST };
  seen.add(id);
  let cost: Cost = { ...ZERO_COST };
  for (const a of c.atoms) {
    const unit = atomUnitCost(a, laborRate);
    const q = Number(a.quantity);
    cost = addCost(cost, { ...ZERO_COST, [a.category]: unit * q, hours: a.category === "arbeid" ? q : 0 });
  }
  for (const ch of c.children) cost = addCost(cost, componentCost(ch.id, catalog, laborRate, new Set(seen)), Number(ch.quantity));
  return cost;
}

/** Sale price per unit: every category's cost times (1 + its margin). */
export function salePrice(cost: Cost, margins: Margins): number {
  return r4(CATEGORIES.reduce((s, k) => s + cost[k] * (1 + (Number(margins[k]) || 0) / 100), 0));
}

/** Total cost price per unit, all categories. */
export const costTotal = (cost: Cost) => r4(CATEGORIES.reduce((s, k) => s + cost[k], 0));

/** Rounds the quote total to whole euros, 0,5 and up rounds up. Returns the rounded total and the difference. */
export function roundQuoteTotal(total: number): { total: number; rounding: number } {
  const rounded = Math.floor(round2(total) + 0.5);
  return { total: rounded, rounding: round2(rounded - total) };
}

/** Cost row as stored on a quote line (cost_* columns). */
export const costColumns = (c: Cost) => ({
  cost_materiaal: c.materiaal,
  cost_arbeid: c.arbeid,
  cost_onderaanneming: c.onderaanneming,
  cost_materieel: c.materieel,
  labor_hours: c.hours,
});

export const costFromLine = (l: {
  cost_materiaal?: number | string | null;
  cost_arbeid?: number | string | null;
  cost_onderaanneming?: number | string | null;
  cost_materieel?: number | string | null;
  labor_hours?: number | string | null;
}): Cost => ({
  materiaal: Number(l.cost_materiaal ?? 0),
  arbeid: Number(l.cost_arbeid ?? 0),
  onderaanneming: Number(l.cost_onderaanneming ?? 0),
  materieel: Number(l.cost_materieel ?? 0),
  hours: Number(l.labor_hours ?? 0),
});

/** Margins of a quote, falling back to the company defaults where the quote has none. */
export function quoteMargins(
  quote: Partial<Record<`margin_${Category}`, number | string | null>>,
  defaults: Partial<Record<`margin_${Category}`, number | string | null>>,
): Margins {
  const pick = (k: Category) => Number(quote[`margin_${k}`] ?? defaults[`margin_${k}`] ?? 0);
  return { materiaal: pick("materiaal"), arbeid: pick("arbeid"), onderaanneming: pick("onderaanneming"), materieel: pick("materieel") };
}

/** Line types that carry a price; the rest (titel, tekst, open) count as not filled in. */
export const PRICED_TYPES = ["component", "leveranciersartikel", "vrije_prijs"] as const;
/** A line is filled when it has a price source AND a computed sale price (a deleted component leaves no price). */
export const isFilled = (l: {
  line_type: string;
  sourcing?: string | null;
  external_amount?: number | string | null;
  unit_price?: number | string | null;
}) => {
  if (l.unit_price === null) return false; // only an explicit null blocks; callers that don't load the price stay lenient
  return l.sourcing === "extern" ? l.external_amount != null : (PRICED_TYPES as readonly string[]).includes(l.line_type);
};
