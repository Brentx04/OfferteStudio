// Pagination for the A4 quote document. Heights are estimates in millimetres:
// good enough to keep rows from being cut, and the same logic serves the
// preview, the client page and printing to PDF.

export const PAGE = { width: 210, height: 297, padX: 18, padTop: 16, padBottom: 14 };

const BODY = PAGE.height - PAGE.padTop - PAGE.padBottom - 12; // 12mm footer strip
const FIRST_HEADER = 84; // logo, addresses, title block
const NEXT_HEADER = 20;
const TABLE_HEAD = 9;
const TOTALS = 34;
export const INVOICE_EXTRA_END = 34; // payment box under the totals of an invoice

export type DocLine = {
  id: string;
  name: string;
  quantity: number | string;
  unit_price: number | string;
  atoms_snapshot: { name: string; quantity: number | string }[];
  note?: string | null;
};

const textLines = (s: string | null | undefined, perLine: number) =>
  s ? s.split("\n").reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)), 0) : 0;

export const atomsText = (l: DocLine) =>
  l.atoms_snapshot.map((a) => a.name + (Number(a.quantity) !== 1 ? ` (${Number(a.quantity)}×)` : "")).join(" · ");

const lineHeight = (l: DocLine) => 10 + textLines(l.note ?? atomsText(l), 105) * 4.2;

export type DocPage = { lines: DocLine[]; first: boolean; last: boolean };

export function paginate(lines: DocLine[], intro: string | null, terms: string | null, extraEnd = 0): DocPage[] {
  const introH = textLines(intro, 95) * 5 + (intro ? 6 : 0);
  const endH = TOTALS + extraEnd + (terms ? 10 + textLines(terms, 105) * 4.4 : 0);

  const pages: DocPage[] = [];
  let cur: DocLine[] = [];
  let free = BODY - FIRST_HEADER - introH - TABLE_HEAD;

  for (const l of lines) {
    const h = lineHeight(l);
    if (h > free && cur.length > 0) {
      pages.push({ lines: cur, first: pages.length === 0, last: false });
      cur = [];
      free = BODY - NEXT_HEADER - TABLE_HEAD;
    }
    cur.push(l);
    free -= h;
  }

  if (endH > free && cur.length > 0) {
    pages.push({ lines: cur, first: pages.length === 0, last: false });
    cur = [];
  }
  pages.push({ lines: cur, first: pages.length === 0, last: true });
  return pages;
}
