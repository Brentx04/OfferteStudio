// Checks the pricing rules (src/lib/pricing.ts) with small, hand-computed cases.
// Run: node scripts/check-pricing.mjs
import { atomUnitCost, componentCost, salePrice, roundQuoteTotal, quoteMargins, isFilled, costTotal } from "../src/lib/pricing.ts";

let failed = 0;
const eq = (name, got, want) => {
  const ok = typeof want === "number" ? Math.abs(got - want) < 1e-6 : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${ok ? "" : `: kreeg ${JSON.stringify(got)}, verwacht ${JSON.stringify(want)}`}`);
};

// Atom cost: supplier price wins, own price next, labour without price = hourly rate.
eq("leveranciersprijs wint", atomUnitCost({ category: "materiaal", quantity: 1, unit_price: 9, supplier_price: 3.85 }, 42), 3.85);
eq("eigen prijs", atomUnitCost({ category: "materiaal", quantity: 1, unit_price: 9 }, 42), 9);
eq("arbeid zonder prijs = uurtarief", atomUnitCost({ category: "arbeid", quantity: 0.4, unit_price: 0 }, 42), 42);
eq("materiaal zonder prijs = 0", atomUnitCost({ category: "materiaal", quantity: 1, unit_price: 0 }, 42), 0);

// Component: 2 m kabel à 1,12 + doos 0,36 + 0,4 u arbeid à 42.
const catalog = new Map([
  ["stop", { id: "stop", atoms: [
    { category: "materiaal", quantity: 2, unit_price: 0, supplier_price: 1.12 },
    { category: "materiaal", quantity: 1, unit_price: 0.36 },
    { category: "arbeid", quantity: 0.4, unit_price: 0 },
  ], children: [] }],
  ["keuken", { id: "keuken", atoms: [{ category: "arbeid", quantity: 0.5, unit_price: 0 }], children: [{ id: "stop", quantity: 3 }] }],
  ["lus", { id: "lus", atoms: [], children: [{ id: "lus", quantity: 1 }] }],
]);
const stop = componentCost("stop", catalog, 42);
eq("component materiaal", stop.materiaal, 2.6);
eq("component arbeid", stop.arbeid, 16.8);
eq("component uren", stop.hours, 0.4);
const keuken = componentCost("keuken", catalog, 42);
eq("genest: materiaal 3x", keuken.materiaal, 7.8);
eq("genest: arbeid 3x16,8 + 21", keuken.arbeid, 71.4);
eq("genest: uren 3x0,4 + 0,5", keuken.hours, 1.7);
eq("lus blijft eindig", costTotal(componentCost("lus", catalog, 42)), 0);

// Sale price: every category times (1 + margin).
const m = { materiaal: 25, arbeid: 35, onderaanneming: 10, materieel: 15 };
eq("verkoopprijs", salePrice(stop, m), 2.6 * 1.25 + 16.8 * 1.35);
eq("marges uit offerte, anders standaard", quoteMargins({ margin_materiaal: 30 }, { margin_materiaal: 25, margin_arbeid: 35 }), { materiaal: 30, arbeid: 35, onderaanneming: 0, materieel: 0 });

// Rounding to whole euro, 0,5 rounds up.
eq("1234,49 naar beneden", roundQuoteTotal(1234.49), { total: 1234, rounding: -0.49 });
eq("1234,50 naar boven", roundQuoteTotal(1234.5), { total: 1235, rounding: 0.5 });
eq("77955,74 naar boven", roundQuoteTotal(77955.74), { total: 77956, rounding: 0.26 });

// Filled lines.
eq("component met prijs is ingevuld", isFilled({ line_type: "component", unit_price: 40.69 }), true);
eq("component zonder prijs is leeg", isFilled({ line_type: "component", unit_price: null }), false);
eq("open lijn is leeg", isFilled({ line_type: "open" }), false);
eq("extern met bedrag is ingevuld", isFilled({ line_type: "open", sourcing: "extern", external_amount: 1000 }), true);
eq("extern zonder bedrag is leeg", isFilled({ line_type: "open", sourcing: "extern", external_amount: null }), false);

console.log(failed ? `\n${failed} mislukt` : "\nAlle prijsregels kloppen");
process.exit(failed ? 1 : 0);
