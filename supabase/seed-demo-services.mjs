// Extra demo data for the services Electro Technics offers besides electricity
// (heating, plumbing, air conditioning and heat pumps, ventilation, solar panels).
// Run after seed-demo.mjs:  node --env-file=.env.local supabase/seed-demo-services.mjs
// Additive only. Components and requests are added once (guarded by the SVC- SKU prefix).
// When the work_types column exists (migration 20261209120000), it also fills in the type of
// work for every demo request; that part can be re-run safely.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (for example with --env-file=.env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}
const daysAgo = (d) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() - d);
  t.setUTCHours(9, 30, 0, 0);
  return t.toISOString();
};

// ---------- components per service ----------
const COMPONENTS = [
  ["Warmtepomp lucht-water 8 kW", "Monoblok warmtepomp met buitenunit en hydraulische module", "Airco & warmtepompen", [["Buitenunit 8 kW", "SVC-WP-01", 5450], ["Hydraulische module", "SVC-WP-02", 1180], ["Buffervat 100 l", "SVC-WP-03", 420], ["Montage en inbedrijfstelling", "SVC-WP-04", 950]]],
  ["Airco single split 3,5 kW", "Wandunit met buitenunit, inclusief leidingen tot 5 m", "Airco & warmtepompen", [["Binnenunit wand 3,5 kW", "SVC-AC-01", 690], ["Buitenunit 3,5 kW", "SVC-AC-02", 840], ["Koelleidingen (per meter)", "SVC-AC-03", 32, 5], ["Montage en vacumeren", "SVC-AC-04", 380]]],
  ["Condensatieketel gas 24 kW", "Combiketel voor verwarming en sanitair warm water", "Verwarming", [["Condensatieketel 24 kW", "SVC-KT-01", 2150], ["Rookgasafvoer concentrisch", "SVC-KT-02", 260], ["Kamerthermostaat modulerend", "SVC-KT-03", 145], ["Plaatsing en keuring", "SVC-KT-04", 620]]],
  ["Radiator vervangen", "Paneelradiator type 22 met thermostatische kraan", "Verwarming", [["Paneelradiator 600x1000", "SVC-RAD-01", 235], ["Thermostatische kraan", "SVC-RAD-02", 38], ["Werkuur verwarming", "SVC-UUR-01", 58, 2]]],
  ["Badkamer sanitair basis", "Toilet, lavabo en douchekraan geplaatst", "Sanitair", [["Hangtoilet met inbouwreservoir", "SVC-SAN-01", 540], ["Lavabo met kraan", "SVC-SAN-02", 310], ["Thermostatische douchekraan", "SVC-SAN-03", 265], ["Werkuur sanitair", "SVC-UUR-02", 56, 8]]],
  ["Boiler elektrisch 150 l", "Elektrische boiler met veiligheidsgroep", "Sanitair", [["Boiler 150 l", "SVC-BOI-01", 520], ["Veiligheidsgroep", "SVC-BOI-02", 48], ["Plaatsing", "SVC-BOI-03", 180]]],
  ["Ventilatie systeem D", "Balansventilatie met warmteterugwinning voor een woning", "Ventilatie", [["Ventilatie-unit met WTW", "SVC-VEN-01", 2350], ["Kanalen en ventielen (set)", "SVC-VEN-02", 980], ["Bedieningsschakelaar", "SVC-VEN-03", 85], ["Montage en inregeling", "SVC-VEN-04", 1100]]],
  ["Ventilatie systeem C", "Vraaggestuurde afzuiging met roosters in de ramen", "Ventilatie", [["Afzuigunit vraaggestuurd", "SVC-VEN-05", 890], ["Raamroosters", "SVC-VEN-06", 65, 6], ["Montage", "SVC-VEN-07", 450]]],
  ["Zonnepanelen 4 kWp", "Installatie met 10 panelen en omvormer", "Zonnepanelen", [["Zonnepaneel 400 Wp", "SVC-PV-01", 165, 10], ["Omvormer 4 kW", "SVC-PV-02", 980], ["Montagesysteem dak", "SVC-PV-03", 520], ["AREI-keuring PV", "SVC-PV-04", 175], ["Montage", "SVC-PV-05", 850]]],
  ["Thuisbatterij 5 kWh", "Batterij gekoppeld aan de zonnepanelen", "Zonnepanelen", [["Batterij 5 kWh", "SVC-BAT-01", 3100], ["Hybride aansluiting", "SVC-BAT-02", 420], ["Plaatsing", "SVC-BAT-03", 380]]],
];

const REQUESTS = [
  { client: ["Gert en Lien Vanhove", "demo.vanhove@example.com", "+32 470 20 20 01", "Spurkerweg 18, 3740 Bilzen", null], title: "Warmtepomp en vloerverwarming nieuwbouw", status: "nieuwe_aanvraag", age: 1, notes: "Via het offerteformulier op de website.", types: ["verwarming", "airco_warmtepompen"] },
  { client: ["Kinesistenpraktijk Beweeg", "demo.beweeg@example.com", "+32 89 30 30 30", "Stationsstraat 4, 3740 Bilzen", "BE 0745.222.333"], title: "Airco in drie behandelruimtes", status: "te_contacteren", age: 3, notes: null, types: ["airco_warmtepompen"] },
  { client: ["Marc Peeters", "demo.mpeeters@example.com", "+32 470 20 20 03", "Hasseltsestraat 77, 3740 Bilzen", null], title: "Zonnepanelen en thuisbatterij", status: "gecontacteerd", age: 5, notes: "Dak op het zuiden, ongeveer 30 m².", types: ["zonnepanelen", "elektriciteit"] },
  { client: ["Familie Driesen", "demo.driesen@example.com", "+32 470 20 20 04", "Kerkplein 2, 3740 Munsterbilzen", null], title: "Renovatie badkamer met nieuwe boiler", status: "offerte_op_te_maken", age: 8, notes: null, types: ["sanitair"] },
  { client: ["Bouwbedrijf Vermeulen", null], title: "Ventilatie systeem D appartementen", status: "nieuwe_aanvraag", age: 2, notes: "Vier appartementen, plannen volgen per mail.", types: ["ventilatie"] },
];

// Type of work for the demo requests from seed.sql and seed-demo.mjs, by title.
const EXISTING_TYPES = {
  "Elektriciteit nieuwbouw": ["elektriciteit"],
  "Renovatie woonkamer": ["elektriciteit"],
  "Extra stopcontacten garage": ["elektriciteit"],
  "Laadpunten e-bikes in de winkel": ["elektriciteit"],
  "Verlichting tuin en terras": ["elektriciteit"],
  "Keuring appartement Mol": ["elektriciteit"],
  "Nieuwe kringen bakkerij": ["elektriciteit"],
  "Renovatie keuken": ["elektriciteit"],
  "Renovatie badkamer en slaapkamers": ["elektriciteit", "sanitair"],
  "Renovatie studio Geel": ["elektriciteit"],
  "Elektriciteit nieuwbouw Beringen": ["elektriciteit"],
  "Laadpaalaansluiting oprit": ["elektriciteit"],
  "Verlichting winkelruimte": ["elektriciteit"],
  "Domotica winkel": ["elektriciteit"],
  "Zolderkamer inrichten": ["elektriciteit"],
};

// ---------- components and requests (once) ----------
const done = await must("check", db.from("atoms").select("id").like("sku", "SVC-%").limit(1));
if (done.length) {
  console.log("Service components are already present. Skipping components and requests.");
} else {
  for (const [name, description, category, atoms] of COMPONENTS) {
    const c = await must(`component ${name}`, db.from("components").insert({ name, description, category }).select("id").single());
    await must(`atoms ${name}`, db.from("atoms").insert(atoms.map(([n, sku, price, qty = 1], i) => ({ component_id: c.id, name: n, sku, unit_price: price, quantity: qty, position: i }))));
  }
  console.log(`Components added: ${COMPONENTS.length}`);

  for (const r of REQUESTS) {
    let clientId;
    const [name, email, phone, address, vat_number] = r.client;
    if (email) {
      clientId = (await must(`client ${name}`, db.from("clients").insert({ name, email, phone, address, vat_number }).select("id").single())).id;
    } else {
      clientId = (await must(`client ${name}`, db.from("clients").select("id").eq("name", name).limit(1).single())).id;
    }
    const top = await must("position", db.from("requests").select("position").eq("status", r.status).order("position", { ascending: false }).limit(1).maybeSingle());
    await must(`request ${r.title}`, db.from("requests").insert({
      client_id: clientId, title: r.title, notes: r.notes, status: r.status,
      position: (top?.position ?? 0) + 1000, created_at: daysAgo(r.age),
    }));
  }
  console.log(`Requests added: ${REQUESTS.length}`);
}

// ---------- type of work (only when the column exists; safe to re-run) ----------
const probe = await db.from("requests").select("work_types").limit(1);
if (probe.error) {
  console.log("Column requests.work_types does not exist yet. Run migration 20261209120000_request_work_types.sql, then run this script again.");
} else {
  const types = { ...EXISTING_TYPES, ...Object.fromEntries(REQUESTS.map((r) => [r.title, r.types])) };
  let n = 0;
  for (const [title, t] of Object.entries(types)) {
    const rows = await must(`types ${title}`, db.from("requests").update({ work_types: t }).eq("title", title).select("id"));
    n += rows.length;
  }
  console.log(`Type of work set on ${n} requests.`);
}
console.log("Done.");
