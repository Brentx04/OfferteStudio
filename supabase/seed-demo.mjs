// Demo data for phase 1: fills every screen (inventory, pipeline, quotes, invoices, inbox).
// Run once against the free test project:  node --env-file=.env.local supabase/seed-demo.mjs
// Additive only. It stops if the demo data is already there (clients with a demo.*@example.com address).
// All client e-mail addresses use example.com, so nothing can reach a real inbox.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (for example with --env-file=.env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const daysAgo = (d, h = 10) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() - d);
  t.setUTCHours(h, 0, 0, 0);
  return t.toISOString();
};
const dateOnly = (iso, plusDays = 0) => {
  const t = new Date(iso);
  t.setUTCDate(t.getUTCDate() + plusDays);
  return t.toISOString().slice(0, 10);
};

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}

// ---------- guard ----------
const existing = await must("check", db.from("clients").select("id").like("email", "demo.%@example.com").limit(1));
if (existing.length) {
  console.log("Demo data is already present. Nothing to do.");
  process.exit(0);
}

// ---------- inventory: components with atoms ----------
const COMPONENTS = [
  ["Stopcontact met kinderbeveiliging", "Inbouwstopcontact met randaarde en kinderbeveiliging", "Schakelmateriaal", [["Dekplaatje", "DEM-DEK-10", 2.6], ["Inbouwdoos", "DEM-POT-10", 1.2], ["Mechanisme met kinderbeveiliging", "DEM-STE-10", 6.4]]],
  ["Stopcontact met USB-A en USB-C", "Stopcontact met twee USB-laadpoorten", "Schakelmateriaal", [["Dekplaatje", "DEM-DEK-11", 2.6], ["Inbouwdoos", "DEM-POT-10", 1.2], ["Mechanisme met USB-lader", "DEM-USB-11", 32.5]]],
  ["Wisselschakelaar", "Schakelaar voor bediening vanaf twee plaatsen", "Schakelmateriaal", [["Dekplaatje", "DEM-DEK-12", 2.5], ["Inbouwdoos", "DEM-POT-10", 1.2], ["Wisselmechanisme", "DEM-WIS-12", 5.9]]],
  ["Dimmer LED", "Universele LED-dimmer, 5 tot 200 W", "Schakelmateriaal", [["Dekplaatje dimmer", "DEM-DEK-13", 3.1], ["Inbouwdoos", "DEM-POT-10", 1.2], ["Dimmermechanisme", "DEM-DIM-13", 48.0]]],
  ["Buitenstopcontact IP55", "Opbouwstopcontact voor buiten met klapdeksel", "Buitenaansluiting", [["Opbouwdoos IP55", "DEM-IP-20", 7.8], ["Mechanisme met klapdeksel", "DEM-IP-21", 11.4], ["Kabelwartel", "DEM-WAR-22", 0.9, 2]]],
  ["Laadpaalaansluiting", "Voeding voor een laadpaal tot 11 kW, exclusief laadpaal", "Buitenaansluiting", [["Kabel 5G6 (per meter)", "DEM-KAB-30", 6.2, 15], ["Differentieelschakelaar 30 mA type A", "DEM-DIF-31", 74.0], ["Automaat 3P 20 A", "DEM-AUT-32", 38.5]]],
  ["LED-inbouwspot", "Dimbare inbouwspot, warm wit", "Verlichting", [["LED-spot 6 W", "DEM-SPT-40", 14.9], ["Inbouwring", "DEM-RNG-41", 3.4], ["Wago-klem", "DEM-WAG-42", 0.35, 2]]],
  ["Plafondlichtpunt", "Lichtpunt met centraaldoos en klemmen", "Verlichting", [["Centraaldoos plafond", "DEM-CEN-43", 2.9], ["Wago-klem", "DEM-WAG-42", 0.35, 3], ["Kroonsteen", "DEM-KRO-44", 0.6]]],
  ["LED-strip keuken (per meter)", "LED-strip met aluminium profiel en afdekkap", "Verlichting", [["LED-strip 24 V (per meter)", "DEM-STR-45", 9.5], ["Aluminium profiel (per meter)", "DEM-PRF-46", 6.8], ["Afdekkap (per meter)", "DEM-KAP-47", 2.1]]],
  ["Bekabeling kring 2,5 mm²", "Nieuwe kring stopcontacten, per 10 meter", "Bekabeling", [["Kabel XVB 3G2,5 (per meter)", "DEM-XVB-50", 1.45, 10], ["Buis 20 mm (per meter)", "DEM-BUI-51", 0.55, 10], ["Bevestigingsclips", "DEM-CLP-52", 0.08, 20]]],
  ["Bekabeling kring 1,5 mm²", "Nieuwe kring verlichting, per 10 meter", "Bekabeling", [["Kabel XVB 3G1,5 (per meter)", "DEM-XVB-53", 1.05, 10], ["Buis 16 mm (per meter)", "DEM-BUI-54", 0.45, 10], ["Bevestigingsclips", "DEM-CLP-52", 0.08, 20]]],
  ["Zekeringkast 2 rijen", "Lege verdeelkast met 2 rijen en hoofdschakelaar", "Verdeelkast", [["Verdeelkast 2 rijen", "DEM-KST-60", 64.0], ["Hoofdschakelaar 40 A", "DEM-HFD-61", 29.5], ["Aardingsrail", "DEM-ARD-62", 6.2]]],
  ["Automaat 1P+N 16 A", "Automatische zekering voor een kring", "Verdeelkast", [["Automaat 1P+N 16 A", "DEM-AUT-63", 12.9], ["Kamverbinder (stuk)", "DEM-KAM-64", 1.1]]],
  ["Differentieel 300 mA", "Algemene differentieelschakelaar 2P 40 A", "Verdeelkast", [["Differentieel 2P 40 A 300 mA", "DEM-DIF-65", 58.0]]],
  ["Rookmelder gekoppeld", "Draadloos koppelbare rookmelder met 10 jaar batterij", "Veiligheid", [["Rookmelder", "DEM-ROK-70", 39.0], ["Montageplaat", "DEM-MNT-71", 2.4]]],
  ["Videofoon", "Videofoon met buitenpost en binnenscherm", "Domotica", [["Buitenpost met camera", "DEM-VID-80", 189.0], ["Binnenscherm 7 inch", "DEM-VID-81", 164.0], ["Voeding", "DEM-VID-82", 34.0]]],
  ["Slimme schakelaar", "Schakelaar met app-bediening en tijdschema", "Domotica", [["Dekplaatje", "DEM-DEK-12", 2.5], ["Inbouwdoos", "DEM-POT-10", 1.2], ["Slim mechanisme", "DEM-SLM-83", 54.0]]],
  ["Keuringsattest AREI", "Keuring van de installatie door een erkend organisme", "Diensten", [["Keuring residentieel", "DEM-KEU-90", 165.0]]],
  ["Arbeid elektricien (per uur)", "Werkuur van een elektricien", "Diensten", [["Werkuur", "DEM-UUR-91", 52.0]]],
];

const comps = {};
for (const [name, description, category, atoms] of COMPONENTS) {
  const c = await must(`component ${name}`, db.from("components").insert({ name, description, category }).select("id").single());
  const rows = atoms.map(([n, sku, price, qty = 1], i) => ({ component_id: c.id, name: n, sku, unit_price: price, quantity: qty, position: i }));
  await must(`atoms ${name}`, db.from("atoms").insert(rows));
  comps[name] = { id: c.id, name, description, atoms: rows };
}
// Existing seed components can be used in quotes too.
const seeded = await must("seed components", db.from("components").select("id, name, description, atoms(name, sku, unit_price, quantity, position)").in("name", ["Stopcontact enkelvoudig", "Schakelaar enkelpolig", "Dubbel stopcontact"]));
for (const s of seeded) comps[s.name] = { id: s.id, name: s.name, description: s.description, atoms: [...s.atoms].sort((a, b) => a.position - b.position) };
console.log(`Components added: ${COMPONENTS.length}`);

// Same snapshot rule as addQuoteLine: unit price = sum of atom price x quantity.
function line(compName, quantity, position) {
  const c = comps[compName];
  if (!c) throw new Error(`Unknown component ${compName}`);
  const unit = round2(c.atoms.reduce((s, a) => s + Number(a.unit_price) * Number(a.quantity), 0));
  return {
    component_id: c.id,
    name: c.name,
    description: c.description,
    quantity,
    unit_price: unit,
    atoms_snapshot: c.atoms.map(({ name, sku, unit_price, quantity: q }) => ({ name, sku, unit_price, quantity: q })),
    position,
  };
}
const totalExcl = (lines) => round2(lines.reduce((s, l) => s + round2(l.quantity * l.unit_price), 0));

// ---------- clients ----------
const CLIENTS = [
  ["Bouwbedrijf Vermeulen", "demo.vermeulen@example.com", "+32 470 10 10 01", "Kanaalweg 14, 3580 Beringen", "BE 0456.111.222"],
  ["Familie Claes", "demo.claes@example.com", "+32 470 10 10 02", "Lindenlaan 3, 3500 Hasselt", null],
  ["Bakkerij De Korenaar", "demo.korenaar@example.com", "+32 11 22 33 44", "Markt 21, 3800 Sint-Truiden", "BE 0789.333.444"],
  ["Sofie Wouters", "demo.wouters@example.com", "+32 470 10 10 04", "Heidestraat 52, 3530 Houthalen", null],
  ["Immo Kempen", "demo.immokempen@example.com", "+32 14 55 66 77", "Grote Markt 9, 2400 Mol", "BE 0612.555.666"],
  ["Tom en An Jacobs-Maes", "demo.jacobs@example.com", "+32 470 10 10 06", "Kerkstraat 117, 3600 Genk", null],
  ["Fietsenwinkel Op Wielen", "demo.opwielen@example.com", "+32 89 77 88 99", "Stationsplein 2, 3650 Dilsen-Stokkem", "BE 0734.777.888"],
  ["Jan Lemmens", "demo.lemmens@example.com", "+32 470 10 10 08", "Molenweg 6, 3920 Lommel", null],
];
const clients = {};
for (const [name, email, phone, address, vat_number] of CLIENTS) {
  const c = await must(`client ${name}`, db.from("clients").insert({ name, email, phone, address, vat_number }).select("id").single());
  clients[name] = c.id;
}
console.log(`Clients added: ${CLIENTS.length}`);

// ---------- requests, quotes, invoices, messages ----------
// One scenario per row; together they cover every pipeline column and every quote and invoice status.
const SCENARIOS = [
  { client: "Jan Lemmens", title: "Extra stopcontacten garage", status: "nieuwe_aanvraag", age: 1, notes: "Klant belde, wil 4 extra stopcontacten en een buitenstopcontact." },
  { client: "Fietsenwinkel Op Wielen", title: "Laadpunten e-bikes in de winkel", status: "nieuwe_aanvraag", age: 2, notes: "Via het contactformulier." },
  { client: "Sofie Wouters", title: "Verlichting tuin en terras", status: "te_contacteren", age: 4, notes: "Wil een prijsidee voor spots en een buitenstopcontact." },
  { client: "Immo Kempen", title: "Keuring appartement Mol", status: "gecontacteerd", age: 6, notes: "Plaatsbezoek gepland volgende week." },
  {
    client: "Bakkerij De Korenaar", title: "Nieuwe kringen bakkerij", status: "offerte_op_te_maken", age: 7,
    quote: { status: "draft", lines: [["Bekabeling kring 2,5 mm²", 4], ["Automaat 1P+N 16 A", 4], ["Stopcontact met kinderbeveiliging", 6]] },
  },
  {
    client: "Tom en An Jacobs-Maes", title: "Renovatie keuken", status: "offerte_opgemaakt_niet_verstuurd", age: 9,
    quote: {
      status: "draft", vat: 6,
      intro: "Bedankt voor uw aanvraag. Hieronder vindt u onze offerte voor de elektriciteit in uw gerenoveerde keuken.",
      terms: "Btw 6% voor renovatie van een woning ouder dan 10 jaar. Prijzen inclusief plaatsing, exclusief breekwerk.",
      lines: [["Stopcontact met USB-A en USB-C", 2], ["Dubbel stopcontact", 4], ["LED-inbouwspot", 6], ["LED-strip keuken (per meter)", 3], ["Dimmer LED", 1], ["Arbeid elektricien (per uur)", 8]],
    },
  },
  {
    client: "Familie Claes", title: "Renovatie badkamer en slaapkamers", status: "offerte_verstuurd", age: 12,
    quote: { status: "sent", sentAgo: 3, vat: 6, lines: [["Stopcontact enkelvoudig", 5], ["Wisselschakelaar", 2], ["Plafondlichtpunt", 4], ["Rookmelder gekoppeld", 3], ["Arbeid elektricien (per uur)", 10]] },
  },
  {
    client: "Immo Kempen", title: "Renovatie studio Geel", status: "wachten", age: 18,
    quote: { status: "sent", sentAgo: 9, lines: [["Zekeringkast 2 rijen", 1], ["Differentieel 300 mA", 1], ["Automaat 1P+N 16 A", 6], ["Keuringsattest AREI", 1]] },
    messages: [{ type: "question", body: "Is de keuring inbegrepen in de prijs, of komt die er nog bij?", read: false, ago: 2, title: "Nieuwe vraag over {nr}" }],
  },
  {
    client: "Bouwbedrijf Vermeulen", title: "Elektriciteit nieuwbouw Beringen", status: "goedgekeurd", age: 30,
    quote: {
      status: "approved", sentAgo: 20, decidedAgo: 15,
      lines: [["Zekeringkast 2 rijen", 1], ["Differentieel 300 mA", 1], ["Automaat 1P+N 16 A", 10], ["Bekabeling kring 2,5 mm²", 8], ["Bekabeling kring 1,5 mm²", 6], ["Stopcontact enkelvoudig", 18], ["Schakelaar enkelpolig", 9], ["Plafondlichtpunt", 9], ["Videofoon", 1], ["Keuringsattest AREI", 1]],
      invoice: { status: "paid", sentAgo: 15 },
    },
  },
  {
    client: "Sofie Wouters", title: "Laadpaalaansluiting oprit", status: "goedgekeurd", age: 14,
    quote: { status: "approved", sentAgo: 8, decidedAgo: 5, lines: [["Laadpaalaansluiting", 1], ["Buitenstopcontact IP55", 1], ["Arbeid elektricien (per uur)", 4]], invoice: { status: "sent", sentAgo: 5 } },
  },
  {
    client: "Bakkerij De Korenaar", title: "Verlichting winkelruimte", status: "goedgekeurd", age: 6,
    quote: { status: "approved", sentAgo: 4, decidedAgo: 1, lines: [["LED-inbouwspot", 12], ["Dimmer LED", 2], ["Arbeid elektricien (per uur)", 6]], invoice: { status: "created" } },
  },
  {
    client: "Fietsenwinkel Op Wielen", title: "Domotica winkel", status: "afgekeurd", age: 25,
    quote: { status: "rejected", sentAgo: 18, decidedAgo: 10, lines: [["Slimme schakelaar", 6], ["Videofoon", 1]] },
    messages: [{ type: "rejection", body: "We hebben gekozen voor een andere installateur. Bedankt voor de snelle offerte.", read: true, ago: 10, title: "Offerte {nr} is geweigerd", ntype: "quote_rejected" }],
  },
  {
    client: "Jan Lemmens", title: "Zolderkamer inrichten", status: "te_contacteren", age: 16,
    quote: { status: "revision_requested", sentAgo: 7, decidedAgo: 1, lines: [["Stopcontact enkelvoudig", 4], ["Plafondlichtpunt", 2], ["Bekabeling kring 2,5 mm²", 2], ["Arbeid elektricien (per uur)", 6]] },
    messages: [{ type: "revision_request", body: "Kan het met 2 stopcontacten minder? En graag een dimmer bij het plafondlicht.", read: false, ago: 1, title: "Aangepaste offerte gevraagd voor {nr}: klant contacteren", ntype: "revision_request" }],
  },
];

const quoteNr = (n, iso) => `OFF-${new Date(iso).getUTCFullYear()}-${String(n).padStart(4, "0")}`;
const position = {};
let counts = { requests: 0, quotes: 0, invoices: 0, messages: 0, notifications: 0 };

for (const s of SCENARIOS) {
  const created = daysAgo(s.age);
  position[s.status] = (position[s.status] ?? 0) + 1000;
  const req = await must(`request ${s.title}`, db.from("requests").insert({
    client_id: clients[s.client], title: s.title, notes: s.notes ?? null, status: s.status,
    position: position[s.status], created_at: created,
  }).select("id").single());
  counts.requests++;
  if (!s.quote) continue;

  const q = s.quote;
  const qCreated = daysAgo(Math.max(s.age - 1, 0));
  const sentAt = q.sentAgo != null ? daysAgo(q.sentAgo, 14) : null;
  const quote = await must(`quote ${s.title}`, db.from("quotes").insert({
    request_id: req.id,
    status: q.status,
    vat_rate: q.vat ?? 21,
    intro_text: q.intro ?? "Bedankt voor uw aanvraag. Hieronder vindt u onze offerte.",
    terms_text: q.terms ?? "Prijzen inclusief plaatsing. Bij goedkeuring factureren we een voorschot van 10%.",
    valid_until: dateOnly(qCreated, 30),
    sent_at: sentAt,
    decided_at: q.decidedAgo != null ? daysAgo(q.decidedAgo, 16) : null,
    created_at: qCreated,
  }).select("id, number, created_at").single());
  counts.quotes++;
  const nr = quoteNr(quote.number, quote.created_at);

  const lines = q.lines.map(([name, qty], i) => ({ ...line(name, qty, i), quote_id: quote.id }));
  await must(`lines ${s.title}`, db.from("quote_lines").insert(lines));

  if (q.invoice) {
    const amount = round2(totalExcl(lines) * 0.1);
    const invCreated = daysAgo(q.decidedAgo, 16);
    await must(`invoice ${s.title}`, db.from("invoices").insert({
      quote_id: quote.id, percentage: 10, amount_excl_vat: amount, vat_rate: q.vat ?? 21,
      status: q.invoice.status,
      sent_at: q.invoice.sentAgo != null ? daysAgo(q.invoice.sentAgo, 16) : null,
      created_at: invCreated,
    }));
    counts.invoices++;
    await must("notification approved", db.from("notifications").insert({
      type: "quote_approved", title: `Offerte ${nr} is goedgekeurd`, request_id: req.id, quote_id: quote.id,
      read: q.decidedAgo > 2, created_at: invCreated,
    }));
    counts.notifications++;
  }

  for (const m of s.messages ?? []) {
    const at = daysAgo(m.ago, 15);
    await must("message", db.from("messages").insert({ quote_id: quote.id, type: m.type, body: m.body, read: m.read, created_at: at }));
    counts.messages++;
    await must("notification", db.from("notifications").insert({
      type: m.ntype ?? "question", title: m.title.replace("{nr}", nr), request_id: req.id, quote_id: quote.id, read: m.read, created_at: at,
    }));
    counts.notifications++;
  }
}

// ---------- the existing empty draft quote gets lines, so its builder is not empty ----------
const emptyDrafts = await must("empty drafts", db.from("quotes").select("id, quote_lines(id)").eq("status", "draft"));
for (const d of emptyDrafts.filter((d) => d.quote_lines.length === 0)) {
  const lines = [["Stopcontact enkelvoudig", 12], ["Schakelaar enkelpolig", 6], ["Dubbel stopcontact", 4]].map(([n, q], i) => ({ ...line(n, q, i), quote_id: d.id }));
  await must("fill empty draft", db.from("quote_lines").insert(lines));
}

console.log(`Requests: ${counts.requests}, quotes: ${counts.quotes}, invoices: ${counts.invoices}, messages: ${counts.messages}, notifications: ${counts.notifications}`);
console.log("Done.");
