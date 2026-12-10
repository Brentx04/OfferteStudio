// Demo catalogue for the calculation model (uitbreiding 9 december 2026): fictitious Cebeo
// supplier articles, components built from atoms with cost price, labour in hours, the two
// groups (appartementen with cable included, industrie with cable separate) and nested
// components. All prices are made up; article numbers start with DEMO-.
// Run after the migrations:  node --env-file=.env.local supabase/seed-calculatie.mjs
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function must(label, p) {
  const { data, error } = await p;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

const { id: cebeo } = await must("cebeo", db.from("suppliers").select("id").eq("code", "CEBEO").single());
const exists = await must("guard", db.from("supplier_articles").select("id").like("article_number", "DEMO-%").limit(1));
if (exists.length) {
  console.log("Demo catalogue already present. Nothing to do.");
  process.exit(0);
}

// [article number, description, manufacturer, unit, price]
const ARTICLES = [
  ["DEMO-100001", "Contactdoos 16 A met randaarde, inbouw, schroefklemmen", "DemoFab", "st", 3.85],
  ["DEMO-100002", "Centraalplaat voor contactdoos, wit", "DemoFab", "st", 1.42],
  ["DEMO-100003", "Afdekplaat enkelvoudig, wit", "DemoFab", "st", 1.18],
  ["DEMO-100004", "Afdekplaat tweevoudig horizontaal, wit", "DemoFab", "st", 2.35],
  ["DEMO-100005", "Inbouwdoos 1-voudig, diepte 40 mm", "DemoBox", "st", 0.36],
  ["DEMO-100006", "Inbouwdoos 2-voudig, diepte 40 mm", "DemoBox", "st", 0.74],
  ["DEMO-100007", "Contactdoos 16 A waterdicht IP55, opbouw", "DemoFab", "st", 7.9],
  ["DEMO-100010", "Schakelmechanisme enkelpolig 10 A", "DemoFab", "st", 3.2],
  ["DEMO-100011", "Schakelmechanisme wissel 10 A", "DemoFab", "st", 3.65],
  ["DEMO-100012", "Schakelmechanisme kruis 10 A", "DemoFab", "st", 6.4],
  ["DEMO-100013", "Bedieningsknop enkel, wit", "DemoFab", "st", 1.05],
  ["DEMO-100014", "Universele LED-dimmer 5-200 W", "DemoFab", "st", 38.5],
  ["DEMO-100015", "Bewegingsmelder plafond inbouw 360°", "DemoSens", "st", 46.0],
  ["DEMO-100020", "Kabel XVB-F2 3G2,5 mm²", "DemoKabel", "m", 1.12],
  ["DEMO-100021", "Kabel XVB-F2 3G1,5 mm²", "DemoKabel", "m", 0.78],
  ["DEMO-100022", "Kabel XGB Cca 4x16 mm²", "DemoKabel", "m", 9.6],
  ["DEMO-100023", "Kabel XGB Cca 4x35 mm²", "DemoKabel", "m", 19.8],
  ["DEMO-100024", "Installatiebuis flexibel 16 mm", "DemoBox", "m", 0.29],
  ["DEMO-100030", "Bevestigingsset (klemmen, pluggen, schroeven)", "DemoFix", "set", 0.55],
  ["DEMO-100031", "Kabelgoot Sendzimir 100 mm, per meter", "DemoTray", "m", 8.4],
  ["DEMO-100032", "Kabelgoot Sendzimir 200 mm, per meter", "DemoTray", "m", 12.9],
  ["DEMO-100033", "Ophangbeugel kabelgoot", "DemoTray", "st", 2.1],
  ["DEMO-100040", "Lichtpuntdoos plafond met deksel", "DemoBox", "st", 1.6],
  ["DEMO-100041", "Wago-klem 3-voudig", "DemoFix", "st", 0.31],
  ["DEMO-100050", "Datacontactdoos RJ45 cat 6, inbouw", "DemoData", "st", 9.4],
  ["DEMO-100051", "UTP-kabel cat 6", "DemoData", "m", 0.62],
  ["DEMO-100060", "Rookmelder optisch, 10 jaar batterij", "DemoSafe", "st", 18.9],
  ["DEMO-100070", "Huishoudelijke verdeelkast 3 rijen, inbouw", "DemoPanel", "st", 74.0],
  ["DEMO-100071", "Automaat 1P+N 16 A", "DemoPanel", "st", 9.8],
  ["DEMO-100072", "Differentieelschakelaar 2P 40 A 30 mA type A", "DemoPanel", "st", 41.0],
  ["DEMO-100073", "Differentieelschakelaar 2P 40 A 300 mA", "DemoPanel", "st", 36.5],
];

const articles = await must(
  "articles",
  db.from("supplier_articles").insert(
    ARTICLES.map(([article_number, description, manufacturer, unit, price]) => ({
      supplier_id: cebeo, article_number, description, manufacturer, unit, price, price_date: "2026-12-01", source: "demo",
    })),
  ).select("id, article_number"),
);
const art = Object.fromEntries(articles.map((a) => [a.article_number, a.id]));
const desc = Object.fromEntries(ARTICLES.map((a) => [a[0], a]));
console.log(`Supplier articles: ${articles.length}`);

// Atom shorthands: from a supplier article, labour in hours, or an own cost price.
const A = (nr, qty, category = "materiaal") => ({ kind: "article", nr, qty, category });
const L = (hours) => ({ kind: "labor", qty: hours });
const OWN = (name, qty, unit, price, category) => ({ kind: "own", name, qty, unit, price, category });

// [name, description, category, group, atoms]
const COMPONENTS = [
  ["Inbouwstopcontact enkel 16 A (appartementen)", "Contactdoos met centraalplaat, afdekplaat, inbouwdoos, 5 m kabel en bevestiging", "Stopcontacten", "appartementen",
    [A("DEMO-100001", 1), A("DEMO-100002", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100020", 5), A("DEMO-100024", 5), A("DEMO-100030", 1), L(0.4)]],
  ["Inbouwstopcontact enkel 16 A (industrie)", "Zonder kabel: de kabel wordt apart gerekend", "Stopcontacten", "industrie",
    [A("DEMO-100001", 1), A("DEMO-100002", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100030", 1), L(0.3)]],
  ["Inbouwstopcontact dubbel 16 A (appartementen)", "Twee contactdozen in een dubbele doos, met kabel", "Stopcontacten", "appartementen",
    [A("DEMO-100001", 2), A("DEMO-100002", 2), A("DEMO-100004", 1), A("DEMO-100006", 1), A("DEMO-100020", 6), A("DEMO-100024", 6), A("DEMO-100030", 1), L(0.55)]],
  ["Stopcontact waterdicht IP55 (appartementen)", "Opbouw, met kabel", "Stopcontacten", "appartementen",
    [A("DEMO-100007", 1), A("DEMO-100020", 6), A("DEMO-100030", 1), L(0.45)]],
  ["Schakelaar enkelpolig inbouw (appartementen)", "Mechanisme, knop, afdekplaat, inbouwdoos en 4 m kabel", "Schakelaars", "appartementen",
    [A("DEMO-100010", 1), A("DEMO-100013", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100021", 4), A("DEMO-100024", 4), A("DEMO-100030", 1), L(0.35)]],
  ["Wisselschakelaar inbouw (appartementen)", "Mechanisme, knop, afdekplaat, inbouwdoos en 6 m kabel", "Schakelaars", "appartementen",
    [A("DEMO-100011", 1), A("DEMO-100013", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100021", 6), A("DEMO-100024", 6), A("DEMO-100030", 1), L(0.45)]],
  ["Kruisschakelaar inbouw (appartementen)", "Mechanisme, knop, afdekplaat, inbouwdoos en 6 m kabel", "Schakelaars", "appartementen",
    [A("DEMO-100012", 1), A("DEMO-100013", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100021", 6), A("DEMO-100024", 6), A("DEMO-100030", 1), L(0.5)]],
  ["Dimmer universeel inbouw", "LED-dimmer met afdekplaat en inbouwdoos", "Schakelaars", "appartementen",
    [A("DEMO-100014", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100030", 1), L(0.5)]],
  ["Bewegingsmelder plafond", "Inbouw 360°, met aansluiting", "Schakelaars", "industrie",
    [A("DEMO-100015", 1), A("DEMO-100040", 1), A("DEMO-100041", 2), L(0.6)]],
  ["Lichtpunt plafond (appartementen)", "Lichtpuntdoos, klemmen en 6 m kabel", "Verlichting", "appartementen",
    [A("DEMO-100040", 1), A("DEMO-100041", 2), A("DEMO-100021", 6), A("DEMO-100024", 6), L(0.35)]],
  ["Datapunt RJ45 cat 6", "Contactdoos, afdekplaat, inbouwdoos en 25 m UTP", "Data", "appartementen",
    [A("DEMO-100050", 1), A("DEMO-100003", 1), A("DEMO-100005", 1), A("DEMO-100051", 25), L(0.5)]],
  ["Rookmelder optisch", "Autonome rookmelder met montage", "Branddetectie", "appartementen",
    [A("DEMO-100060", 1), L(0.2)]],
  ["Kabelgoot Sendzimir 100 mm per meter", "Goot met ophangbeugels om de 1,5 m", "Leidingen", "industrie",
    [A("DEMO-100031", 1), A("DEMO-100033", 0.67), L(0.25)]],
  ["Kabelgoot Sendzimir 200 mm per meter", "Goot met ophangbeugels om de 1,5 m", "Leidingen", "industrie",
    [A("DEMO-100032", 1), A("DEMO-100033", 0.67), L(0.3)]],
  ["Kabel XVB 3G2,5 per meter (industrie)", "Kabel apart getrokken, langere trekken", "Kabels", "industrie",
    [A("DEMO-100020", 1), A("DEMO-100024", 1), L(0.06)]],
  ["Voedingskabel XGB 4x16 per meter", "Verbindingskabel op kabelgoot", "Kabels", "industrie",
    [A("DEMO-100022", 1), L(0.1)]],
  ["Voedingskabel XGB 4x35 per meter", "Verbindingskabel op kabelgoot", "Kabels", "industrie",
    [A("DEMO-100023", 1), L(0.14)]],
  ["Verdeelkast appartement", "Inbouwkast met hoofddifferentieel, badkamerdifferentieel en 8 automaten", "Verdeelkasten", "appartementen",
    [A("DEMO-100070", 1), A("DEMO-100073", 1), A("DEMO-100072", 1), A("DEMO-100071", 8), A("DEMO-100030", 2), L(4)]],
  ["Keuring huishoudelijke installatie", "Keuring door een erkend organisme (onderaanneming)", "Keuringen", null,
    [OWN("Keuring erkend organisme", 1, "st", 125, "onderaanneming"), L(1.5)]],
  ["Hoogtewerker per dag", "Huur van een schaarlift voor plafondwerk", "Materieel", "industrie",
    [OWN("Schaarlift 8 m, dagprijs", 1, "dag", 145, "materieel")]],
];

const compIds = {};
for (const [name, description, category, group, atoms] of COMPONENTS) {
  const c = await must(`component ${name}`, db.from("components").insert({ name, description, category, catalog_group: group }).select("id").single());
  compIds[name] = c.id;
  const rows = atoms.map((a, i) => {
    if (a.kind === "article") {
      const [, d, manufacturer, unit] = desc[a.nr];
      return { component_id: c.id, name: d, sku: a.nr, quantity: a.qty, unit, unit_price: null, category: a.category, manufacturer, supplier_id: cebeo, supplier_article_id: art[a.nr], position: i };
    }
    if (a.kind === "labor") return { component_id: c.id, name: "Arbeid", sku: null, quantity: a.qty, unit: "u", unit_price: null, category: "arbeid", position: i };
    return { component_id: c.id, name: a.name, sku: null, quantity: a.qty, unit: a.unit, unit_price: a.price, category: a.category, position: i };
  });
  // unit_price is nullable only through the supplier link; the column itself is not null with default 0.
  await must(`atoms ${name}`, db.from("atoms").insert(rows.map((r) => ({ ...r, unit_price: r.unit_price ?? 0 }))));
}
console.log(`Components: ${COMPONENTS.length}`);

// Nested components (two levels): a parent built from components above.
const NESTED = [
  ["Keukeninstallatie appartement", "Vier stopcontacten, aansluitingen kookplaat en oven, lichtpunt", "Pakketten", "appartementen",
    [["Inbouwstopcontact dubbel 16 A (appartementen)", 2], ["Inbouwstopcontact enkel 16 A (appartementen)", 3], ["Lichtpunt plafond (appartementen)", 1]], [L(0.5)]],
  ["Slaapkamer standaard", "Drie stopcontacten, lichtpunt, schakelaar en datapunt", "Pakketten", "appartementen",
    [["Inbouwstopcontact enkel 16 A (appartementen)", 3], ["Lichtpunt plafond (appartementen)", 1], ["Schakelaar enkelpolig inbouw (appartementen)", 1], ["Datapunt RJ45 cat 6", 1]], []],
];
for (const [name, description, category, group, children, atoms] of NESTED) {
  const c = await must(`component ${name}`, db.from("components").insert({ name, description, category, catalog_group: group }).select("id").single());
  await must(`children ${name}`, db.from("component_children").insert(children.map(([child, quantity], i) => ({ parent_id: c.id, child_id: compIds[child], quantity, position: i }))));
  if (atoms.length) await must(`atoms ${name}`, db.from("atoms").insert(atoms.map((a, i) => ({ component_id: c.id, name: "Coördinatie en testen", quantity: a.qty, unit: "u", unit_price: 0, category: "arbeid", position: i }))));
}
console.log(`Nested components: ${NESTED.length}`);
console.log("Done.");
