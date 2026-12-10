import { roundQuoteTotal } from "@/lib/pricing";

export const eur =new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" });

/** Round to cents. Work in cents for sums so totals never drift. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type PricedLine = { quantity: number | string | null; unit_price: number | string | null };

/** Lines without a quantity or price (titles, pro memorie, open lines) count as 0. */
export const lineTotal = (l: PricedLine) => round2(Number(l.quantity ?? 0) * Number(l.unit_price ?? 0));

export function quoteTotals(lines: PricedLine[], vatRate: number | string) {
  const excl = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const vat = round2((excl * Number(vatRate)) / 100);
  return { excl, vat, incl: round2(excl + vat) };
}

/** Totals with the quote total rounded to whole euros; the rounded total is the basis for VAT. */
export function quoteTotalsRounded(lines: PricedLine[], vatRate: number | string) {
  const excl = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  return totalsFromExcl(excl, vatRate);
}

/** Same as quoteTotalsRounded, from an exact excl. total. */
export function totalsFromExcl(excl: number, vatRate: number | string) {
  const { total: exclRounded, rounding } = roundQuoteTotal(excl);
  const vat = round2((exclRounded * Number(vatRate)) / 100);
  return { excl, rounding, exclRounded, vat, incl: round2(exclRounded + vat) };
}

/** Quote number as shown to people, e.g. OFF-2026-0001. */
export const quoteNumber = (n: number, createdAt: string) =>
  `OFF-${new Date(createdAt).getFullYear()}-${String(n).padStart(4, "0")}`;

/** Invoice number as shown to people, e.g. FAC-2026-0001. */
export const invoiceNumber = (n: number, createdAt: string) =>
  `FAC-${new Date(createdAt).getFullYear()}-${String(n).padStart(4, "0")}`;

/** Belgian structured reference (OGM): 10 digits plus a mod 97 check, e.g. +++000/0000/00101+++. */
export function structuredReference(n: number): string {
  const base = n % 1e10;
  const check = base % 97 || 97;
  const digits = `${String(base).padStart(10, "0")}${String(check).padStart(2, "0")}`;
  return `+++${digits.slice(0, 3)}/${digits.slice(3, 7)}/${digits.slice(7)}+++`;
}

/** Amount including VAT, with the VAT rounded to cents first. */
export const inclVat = (excl: number, vatRate: number | string) => round2(excl + round2((excl * Number(vatRate)) / 100));

/**
 * The excl. VAT amount the client sees for a quote: the rounded snapshot stored when it was sent,
 * else the rounded total of its lines. Use this for the 10% advance and every client-facing total.
 */
export function quoteExclBasis(q: { total_excl_vat?: number | string | null; quote_lines: PricedLine[]; vat_rate: number | string }): number {
  if (q.total_excl_vat != null) return round2(Number(q.total_excl_vat));
  return quoteTotalsRounded(q.quote_lines, q.vat_rate).exclRounded;
}
