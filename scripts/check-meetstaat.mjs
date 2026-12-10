// Checks the meetstaat parser against the expected CSVs of the demo data.
// Run: node scripts/check-meetstaat.mjs
// Uses the same mapping the import screen suggests, so it also tests suggestMapping().
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { parseMeetstaat, suggestMapping } from "../src/lib/meetstaat/parse.ts";

const DIR = "Buildplan/Demo_ElectroTechnics_testdata/demo-electro-technics";
const CASES = [
  { file: "DEMO_MS_Elektriciteit_Residentie_Wilgenhof_layoutA.xlsx", csv: "DEMO_verwacht_layoutA.csv" },
  { file: "DEMO_MS_Elektriciteit_Kantoorgebouw_Demohof_layoutB.xlsx", csv: "DEMO_verwacht_layoutB.csv" },
];

function cellValue(v) {
  if (v == null) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "object" && "result" in v) return typeof v.result === "number" || typeof v.result === "string" ? v.result : null;
  if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("");
  return null;
}

async function grid(path) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const ws = wb.worksheets[0];
  const g = [];
  for (let r = 1; r <= ws.rowCount; r++) {
    const row = [];
    for (let c = 1; c <= ws.columnCount; c++) row.push(cellValue(ws.getRow(r).getCell(c).value));
    g.push(row);
  }
  return g;
}

const num = (s) => (s === "" || s == null ? null : Number(s));
let failed = 0;

for (const t of CASES) {
  const g = await grid(`${DIR}/${t.file}`);
  const mapping = suggestMapping(g);
  const { lines, counts, warnings } = parseMeetstaat(g, mapping);
  const got = lines.filter((l) => l.kind !== "titel");
  const expected = readFileSync(`${DIR}/${t.csv}`, "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(";"));

  console.log(`\n${t.file}`);
  console.log(`  mapping ${JSON.stringify(mapping)}`);
  console.log(`  lines: ${counts.post} met hoeveelheid, ${counts.tekst} pro memorie, ${counts.titel} titels, ${counts.priced} met prijs`);
  if (warnings.length) console.log(`  warnings: ${warnings.join(" | ")}`);

  const errors = [];
  if (got.length !== expected.length) errors.push(`aantal lijnen ${got.length}, verwacht ${expected.length}`);
  for (const [i, e] of expected.entries()) {
    const [row, pos, desc, aard, unit, qty, price] = e;
    const l = got[i];
    if (!l) { errors.push(`rij ${row}: ontbreekt`); continue; }
    const diffs = [];
    if (l.row !== Number(row)) diffs.push(`rij ${l.row}`);
    if ((l.position ?? "") !== pos) diffs.push(`positie "${l.position}"`);
    if (l.description !== desc) diffs.push(`omschrijving "${l.description}"`);
    if ((l.meetcode ?? "") !== aard) diffs.push(`aard "${l.meetcode}"`);
    if ((l.unit ?? "") !== unit) diffs.push(`eenheid "${l.unit}"`);
    if (l.quantity !== num(qty)) diffs.push(`hoeveelheid ${l.quantity}`);
    if (l.unitPrice !== num(price)) diffs.push(`prijs ${l.unitPrice}`);
    if (diffs.length) errors.push(`rij ${row} (${pos}): ${diffs.join(", ")}`);
  }
  // Hierarchy: every line hangs under a title; depths stay small; parents come before children.
  const depths = [...new Set(lines.map((l) => l.depth))].sort((a, b) => a - b);
  if (depths.some((d) => d < 1 || d > 6)) errors.push(`onverwachte diepte ${depths.join(",")}`);
  const orphans = got.filter((l) => l.parent == null).length;
  if (orphans) errors.push(`${orphans} lijnen zonder bovenliggende titel`);
  if (lines.some((l, i) => l.parent != null && (l.parent >= i || lines[l.parent].kind !== "titel"))) errors.push("ouder na kind of ouder is geen titel");
  const sample = got.find((l) => !l.ownPosition) ?? got[3];
  const chain = [];
  for (let p = sample.parent; p != null; p = lines[p].parent) chain.unshift(`${lines[p].position} ${lines[p].description}`);
  console.log(`  dieptes ${depths.join(",")}; voorbeeld rij ${sample.row}: ${chain.join(" > ")} > ${sample.description}`);

  if (errors.length) {
    failed++;
    console.log(`  FAIL (${errors.length})`);
    for (const e of errors.slice(0, 15)) console.log(`   - ${e}`);
  } else console.log(`  OK: alle ${expected.length} lijnen kloppen`);
}
process.exit(failed ? 1 : 0);
