import { quoteExclBasis } from "@/lib/money";

// Vorderingsstaten (progress statements): pure math and helpers, plus the project link helper.
// No server-only imports here: the editor (client) uses the math, the actions (server) use the rest.

export type StatementKind = "meetstaat" | "meerwerk";
export type StatementStatus = "concept" | "ingediend" | "goedgekeurd" | "afgekeurd";

export const KIND_LABEL: Record<StatementKind, string> = { meetstaat: "Meetstaat", meerwerk: "Meerwerk" };

export const STATUS_LABEL: Record<StatementStatus, string> = {
  concept: "Concept",
  ingediend: "Ingediend",
  goedgekeurd: "Goedgekeurd",
  afgekeurd: "Afgekeurd",
};

export const STATUS_TONE: Record<StatementStatus, "neutral" | "info" | "success" | "danger"> = {
  concept: "neutral",
  ingediend: "info",
  goedgekeurd: "success",
  afgekeurd: "danger",
};

export const PROJECT_STATUS_LABEL: Record<string, string> = { lopend: "Lopend", opgeleverd: "Opgeleverd", afgesloten: "Afgesloten" };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

/** Project number as shown to people, e.g. PRJ-2026-0001. */
export const projectNumber = (n: number, createdAt: string) =>
  `PRJ-${new Date(createdAt).getFullYear()}-${String(n).padStart(4, "0")}`;

const monthFmt = new Intl.DateTimeFormat("nl-BE", { month: "long", year: "numeric", timeZone: "UTC" });

/** "maart 2026" for a period date such as 2026-03-01. */
export const periodLabel = (period: string) => monthFmt.format(new Date(`${period.slice(0, 10)}T00:00:00Z`));

/** "Meetstaat 3, maart 2026". */
export const statementLabel = (kind: StatementKind, number: number, period: string) =>
  `${KIND_LABEL[kind]} ${number}, ${periodLabel(period)}`;

/** YYYY-MM of a date, for the month picker default. The caller passes the clock. */
export const monthValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** "2026-03" (or "2026-03-17") to the first day of that month, or null when it is not a real month. */
export function monthStart(value: string): string | null {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  return `${m[1]}-${m[2]}-01`;
}

/** Quantity typed by a person: digits with a comma or point, at most three decimals. Null when invalid. */
export function parseQty(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d{1,9}(\.\d{0,3})?$/.test(t)) return null;
  return Number(t);
}

/** Quantity as shown in an input or table, Belgian decimal comma, no trailing zeros. */
export const qtyText = (n: number) => String(round3(n)).replace(".", ",");

const qtyFmt = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 3 });
export const fmtQty = (n: number) => qtyFmt.format(n);

export type ProgressValues = { planned_qty: number; unit_price: number; previous_qty: number; current_qty: number };

export function lineMath(l: ProgressValues) {
  const totalQty = round3(l.previous_qty + l.current_qty);
  const plannedAmount = round2(l.planned_qty * l.unit_price);
  const previousAmount = round2(l.previous_qty * l.unit_price);
  const currentAmount = round2(l.current_qty * l.unit_price);
  return {
    totalQty,
    plannedAmount,
    previousAmount,
    currentAmount,
    cumulativeAmount: round2(previousAmount + currentAmount),
    over: totalQty > round3(l.planned_qty),
  };
}

export function statementTotals(lines: ProgressValues[]) {
  let planned = 0;
  let previous = 0;
  let current = 0;
  let over = 0;
  for (const l of lines) {
    const m = lineMath(l);
    planned += m.plannedAmount;
    previous += m.previousAmount;
    current += m.currentAmount;
    if (m.over) over += 1;
  }
  const p = round2(previous);
  const c = round2(current);
  return { planned: round2(planned), previous: p, current: c, cumulative: round2(p + c), overCount: over };
}

export type QuoteLineSource = {
  id: string;
  name: string;
  unit: string | null;
  quantity: number | string | null;
  unit_price: number | string | null;
  line_type: string | null;
  position_code: string | null;
};

export type NewProgressLine = {
  quote_line_id: string;
  position: number;
  position_code: string | null;
  description: string;
  unit: string | null;
  planned_qty: number;
  unit_price: number;
  previous_qty: number;
  current_qty: number;
};

/**
 * Statement lines from quote lines (already in display order). Titles and text lines are skipped, and so is
 * every line without a quantity or a price. previous maps a quote line id to the cumulative quantity of the
 * earlier statements of the same kind.
 */
export function buildStatementLines(quoteLines: QuoteLineSource[], previous: ReadonlyMap<string, number>): NewProgressLine[] {
  const out: NewProgressLine[] = [];
  for (const l of quoteLines) {
    if (l.line_type === "titel" || l.line_type === "tekst") continue;
    if (l.quantity == null || l.unit_price == null) continue;
    out.push({
      quote_line_id: l.id,
      position: out.length,
      position_code: l.position_code,
      description: l.name,
      unit: l.unit,
      planned_qty: Number(l.quantity),
      unit_price: Number(l.unit_price),
      previous_qty: round3(previous.get(l.id) ?? 0),
      current_qty: 0,
    });
  }
  return out;
}

/** Sums current_qty per quote line over earlier statements. Rows with no quote line are ignored. */
export function cumulativeByQuoteLine(rows: { quote_line_id: string | null; current_qty: number | string }[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows) {
    if (!r.quote_line_id) continue;
    map.set(r.quote_line_id, round3((map.get(r.quote_line_id) ?? 0) + Number(r.current_qty)));
  }
  return map;
}

/** One invoice line per statement line with a current quantity above zero. */
export function invoiceLinesFromStatement(
  lines: { position_code: string | null; description: string; unit: string | null; unit_price: number | string; current_qty: number | string }[],
) {
  const out: { position: number; description: string; quantity: number; unit: string | null; unit_price: number; amount: number }[] = [];
  for (const l of lines) {
    const qty = Number(l.current_qty);
    if (!(qty > 0)) continue;
    const price = Number(l.unit_price);
    out.push({
      position: out.length,
      description: l.position_code ? `${l.position_code} ${l.description}` : l.description,
      quantity: qty,
      unit: l.unit,
      unit_price: price,
      amount: round2(qty * price),
    });
  }
  return out;
}

type Db = {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the Supabase client generics differ per caller
};

/**
 * Puts an approved quote into a project. The request has no project yet: create one (name = request title,
 * this quote is the base quote). It has one: this quote becomes meerwerk of that project. Safe to call twice.
 */
export async function linkQuoteToProject(
  db: Db,
  quote: { id: string; request_id: string; title: string },
): Promise<{ projectId?: string; created?: boolean; error?: string }> {
  const { data: current } = await db.from("quotes").select("project_id").eq("id", quote.id).maybeSingle();
  if (current?.project_id) return { projectId: current.project_id };

  const { data: existing } = await db
    .from("projects")
    .select("id, base_quote_id")
    .eq("request_id", quote.request_id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing) {
    // A project whose base quote was removed adopts this quote as its base. Otherwise this quote is meerwerk.
    const asBase = !existing.base_quote_id;
    if (asBase) await db.from("projects").update({ base_quote_id: quote.id }).eq("id", existing.id);
    const { error } = await db
      .from("quotes")
      .update(asBase ? { project_id: existing.id } : { project_id: existing.id, kind: "meerwerk" })
      .eq("id", quote.id);
    if (error) return { error: "Offerte koppelen aan het project is mislukt." };
    return { projectId: existing.id };
  }

  const { data: project, error } = await db
    .from("projects")
    .insert({ request_id: quote.request_id, name: quote.title, base_quote_id: quote.id })
    .select("id")
    .single();
  if (error?.code === "23505") {
    // A parallel approval created the project first: attach to that one as meerwerk.
    const { data: winner } = await db.from("projects").select("id, base_quote_id").eq("request_id", quote.request_id).maybeSingle();
    if (!winner) return { error: "Project aanmaken is mislukt." };
    const asBase = winner.base_quote_id === quote.id;
    const { error: e2 } = await db.from("quotes").update(asBase ? { project_id: winner.id } : { project_id: winner.id, kind: "meerwerk" }).eq("id", quote.id);
    if (e2) return { error: "Offerte koppelen aan het project is mislukt." };
    return { projectId: winner.id };
  }
  if (error || !project) return { error: "Project aanmaken is mislukt." };
  const { error: linkError } = await db.from("quotes").update({ project_id: project.id }).eq("id", quote.id);
  if (linkError) return { error: "Offerte koppelen aan het project is mislukt." };
  return { projectId: project.id, created: true };
}

/** Total excl. VAT of a quote: the snapshot taken at sending, else the rounded total of the priced lines (quoteExclBasis). */
export function quoteExclTotal(q: {
  total_excl_vat: number | string | null;
  vat_rate: number | string;
  quote_lines: { quantity: number | string | null; unit_price: number | string | null }[] | null;
}): number {
  const priced = (q.quote_lines ?? []).filter((l): l is { quantity: number | string; unit_price: number | string } => l.quantity != null && l.unit_price != null);
  return quoteExclBasis({ total_excl_vat: q.total_excl_vat, vat_rate: q.vat_rate, quote_lines: priced });
}
