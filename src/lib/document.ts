// Pagination for the A4 quote document. Heights are estimates in millimetres:
// good enough to keep rows from being cut, and the same logic serves the
// preview, the client page and printing to PDF.

export const PAGE = { width: 210, height: 297, padX: 18, padTop: 16, padBottom: 14 };

const BODY = PAGE.height - PAGE.padTop - PAGE.padBottom - 12; // 12mm footer strip
const FIRST_HEADER = 84; // logo, addresses, title block
const NEXT_HEADER = 20;
const TABLE_HEAD = 9;
const TOTALS = 40; // includes room for the "Afronding" row
export const INVOICE_EXTRA_END = 34; // payment box under the totals of an invoice

export type DocLine = {
  id: string;
  name: string;
  quantity: number | string | null;
  unit_price: number | string | null;
  atoms_snapshot: { name: string; quantity: number | string }[] | null;
  note?: string | null;
  // Meetstaat fields, absent on simple quotes and invoices.
  line_type?: string | null;
  position_code?: string | null;
  depth?: number | null;
  unit?: string | null;
  meetcode?: string | null;
};

const textLines = (s: string | null | undefined, perLine: number) =>
  s ? s.split("\n").reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)), 0) : 0;

export const atomsText = (l: DocLine) =>
  (l.atoms_snapshot ?? []).map((a) => a.name + (Number(a.quantity) !== 1 ? ` (${Number(a.quantity)}×)` : "")).join(" · ");

/** A quote renders as a meetstaat when it has structure: titles, pro memorie, open lines or position numbers. */
export const isMeetstaat = (lines: DocLine[]) =>
  lines.some((l) => !!l.position_code || l.line_type === "titel" || l.line_type === "tekst" || l.line_type === "open");

/** Styling level of a title: depth 0, 1 and 2 or deeper. */
export const titleLevel = (l: DocLine) => Math.min(Math.max(Number(l.depth ?? 0), 0), 2);

// Meetstaat row heights in mm. Deliberately on the high side so rows are never clipped.
const TITLE_BASE = [12, 10, 8.5];
const TITLE_CHARS = [62, 70, 78]; // characters per line of the heading text, per level
const DESC_CHARS = 37; // characters per line in the description column

function meetstaatHeight(l: DocLine): number {
  if (l.line_type === "titel") {
    const lvl = titleLevel(l);
    return TITLE_BASE[lvl] + (textLines(l.name, TITLE_CHARS[lvl]) - 1) * 5.4;
  }
  if (l.line_type === "tekst") return 3.4 + Math.max(1, textLines(l.name, DESC_CHARS + 20)) * 4.6;
  return 3.4 + Math.max(1, textLines(l.name, DESC_CHARS)) * 4.6;
}

const lineHeight = (l: DocLine) => 10 + textLines(l.note ?? atomsText(l), 105) * 4.2;

export type DocPage = { lines: DocLine[]; first: boolean; last: boolean };

export function paginate(lines: DocLine[], intro: string | null, terms: string | null, extraEnd = 0): DocPage[] {
  const introH = textLines(intro, 95) * 5 + (intro ? 6 : 0);
  const endH = TOTALS + extraEnd + (terms ? 10 + textLines(terms, 105) * 4.4 : 0);
  const meet = isMeetstaat(lines);
  const heightOf = meet ? meetstaatHeight : lineHeight;

  const pages: DocPage[] = [];
  let cur: DocLine[] = [];
  let free = BODY - FIRST_HEADER - introH - TABLE_HEAD;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let h = heightOf(l);
    // A heading never ends a page alone: it needs room for the row after it.
    if (meet && l.line_type === "titel" && i + 1 < lines.length) h += heightOf(lines[i + 1]);
    if (h > free && cur.length > 0) {
      pages.push({ lines: cur, first: pages.length === 0, last: false });
      cur = [];
      free = BODY - NEXT_HEADER - TABLE_HEAD;
    }
    cur.push(l);
    free -= heightOf(l);
  }

  if (endH > free && cur.length > 0) {
    pages.push({ lines: cur, first: pages.length === 0, last: false });
    cur = [];
  }
  pages.push({ lines: cur, first: pages.length === 0, last: true });
  return pages;
}
