export const eur = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" });

/** Round to cents. Work in cents for sums so totals never drift. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type PricedLine = { quantity: number | string; unit_price: number | string };

export const lineTotal = (l: PricedLine) => round2(Number(l.quantity) * Number(l.unit_price));

export function quoteTotals(lines: PricedLine[], vatRate: number | string) {
  const excl = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const vat = round2((excl * Number(vatRate)) / 100);
  return { excl, vat, incl: round2(excl + vat) };
}

/** Quote number as shown to people, e.g. OFF-2026-0001. */
export const quoteNumber = (n: number, createdAt: string) =>
  `OFF-${new Date(createdAt).getFullYear()}-${String(n).padStart(4, "0")}`;
