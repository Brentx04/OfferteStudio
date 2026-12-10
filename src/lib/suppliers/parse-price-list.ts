// Parses a supplier price list (CSV or Excel) into supplier article inputs. Pure apart from the
// Excel branch, which loads the workbook reader on demand.
import type { Grid } from "../meetstaat/parse";
import type { SupplierArticleInput } from "./types";

export type PriceListResult = {
  articles: SupplierArticleInput[];
  /** Rows that were left out, with a Dutch reason. */
  skipped: { row: number; reason: string }[];
  /** Columns that were recognised, for the preview. */
  columns: string[];
  error?: string;
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

const HEADERS: Record<"article_number" | "description" | "manufacturer" | "unit" | "price" | "price_date", string[]> = {
  article_number: ["artikelnummer", "artikelnr", "artnr", "artikelnum", "ref", "referentie", "artikelcode", "articlenumber", "sku"],
  description: ["omschrijving", "beschrijving", "artikel", "description", "benaming"],
  manufacturer: ["fabrikant", "merk", "manufacturer", "brand"],
  unit: ["eenheid", "eh", "unit", "verkoopeenheid"],
  price: ["nettoprijs", "netprijs", "prijs", "inkoopprijs", "price", "netto"],
  price_date: ["datum", "prijsdatum", "date", "geldigvanaf"],
};

/** Splits CSV text on ; , or tab (detected on the first lines). Handles quotes and doubled quotes. */
export function csvToGrid(text: string): Grid {
  const src = text.replace(/^﻿/, "");
  const firstLines = src.split(/\r?\n/).slice(0, 5).join("\n");
  const count = (c: string) => firstLines.split(c).length - 1;
  const sep = [";", "\t", ","].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Belgian and international decimals: "1.234,56", "12,5", "12.50", "€ 3,85". NaN when not a number. */
export function parseDecimal(v: string | number | null | undefined): number {
  if (typeof v === "number") return v;
  if (v == null) return NaN;
  let t = String(v).replace(/[€\s]/g, "");
  if (!/^-?[\d.,]+$/.test(t)) return NaN;
  const lastComma = t.lastIndexOf(","), lastDot = t.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) t = lastComma > lastDot ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (lastComma >= 0) t = t.replace(",", ".");
  return Number(t);
}

/** dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy or yyyy-mm-dd to ISO; null when unreadable. */
export function parseDate(v: string | number | null | undefined): string | null {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (r) { y = +r[1]!; m = +r[2]!; d = +r[3]!; }
  else if ((r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) { d = +r[1]!; m = +r[2]!; y = +r[3]!; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const text = (c: string | number | null | undefined) => (c == null ? "" : String(c).trim());

/** Turns a grid into articles. The header row is the first of the top 10 rows that names both an article number and a price. */
export function parsePriceGrid(grid: Grid, today = new Date().toISOString().slice(0, 10)): PriceListResult {
  const find = (header: string[], names: string[]) => header.findIndex((h) => names.includes(fold(h)));
  let headerRow = -1;
  let cols: Record<keyof typeof HEADERS, number> | null = null;
  for (let r = 0; r < Math.min(grid.length, 10); r++) {
    const header = (grid[r] ?? []).map(text);
    const c = Object.fromEntries(Object.entries(HEADERS).map(([k, names]) => [k, find(header, names)])) as Record<keyof typeof HEADERS, number>;
    if (c.article_number >= 0 && c.price >= 0) { headerRow = r; cols = c; break; }
  }
  if (!cols || headerRow < 0) {
    return { articles: [], skipped: [], columns: [], error: "Kolommen niet herkend. De eerste rij moet minstens 'Artikelnummer' en 'Prijs' bevatten." };
  }
  const labels: Record<keyof typeof HEADERS, string> = { article_number: "Artikelnummer", description: "Omschrijving", manufacturer: "Fabrikant", unit: "Eenheid", price: "Prijs", price_date: "Datum" };
  const columns = (Object.keys(cols) as (keyof typeof HEADERS)[]).filter((k) => cols[k] >= 0).map((k) => labels[k]);

  const articles = new Map<string, SupplierArticleInput>();
  const skipped: { row: number; reason: string }[] = [];
  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    if (row.every((c) => text(c) === "")) continue;
    const n = r + 1;
    const article_number = text(row[cols.article_number]);
    if (!article_number) { skipped.push({ row: n, reason: "geen artikelnummer" }); continue; }
    if (article_number.length > 60) { skipped.push({ row: n, reason: "artikelnummer te lang" }); continue; }
    const price = parseDecimal(row[cols.price]);
    if (!Number.isFinite(price) || price < 0) { skipped.push({ row: n, reason: "prijs ontbreekt of is ongeldig" }); continue; }
    const description = cols.description >= 0 ? text(row[cols.description]) : "";
    const rawDate = cols.price_date >= 0 ? row[cols.price_date] : null;
    const price_date = parseDate(rawDate);
    if (text(rawDate) && !price_date) { skipped.push({ row: n, reason: "datum ongeldig" }); continue; }
    if (articles.has(article_number)) skipped.push({ row: n, reason: "artikelnummer komt dubbel voor, de laatste rij telt" });
    articles.set(article_number, {
      article_number,
      description: (description || article_number).slice(0, 300),
      manufacturer: cols.manufacturer >= 0 ? text(row[cols.manufacturer]).slice(0, 120) || null : null,
      unit: (cols.unit >= 0 ? text(row[cols.unit]) : "").slice(0, 20) || "st",
      price: Math.round(price * 10000) / 10000,
      price_date: price_date ?? today,
    });
  }
  return { articles: [...articles.values()], skipped, columns };
}

/** Reads an uploaded .csv, .txt or .xlsx. Excel uses the first sheet that holds a recognisable header. */
export async function parsePriceFile(fileName: string, bytes: Uint8Array): Promise<PriceListResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    try {
      const { readWorkbook } = await import("@/lib/meetstaat/read-xlsx");
      const sheets = await readWorkbook(bytes);
      let last: PriceListResult | null = null;
      for (const s of sheets) {
        const res = parsePriceGrid(s.grid);
        if (!res.error) return res;
        last ??= res;
      }
      return last ?? { articles: [], skipped: [], columns: [], error: "Het Excelbestand bevat geen werkblad." };
    } catch {
      return { articles: [], skipped: [], columns: [], error: "Het Excelbestand kon niet gelezen worden." };
    }
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    let t = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (t.includes("�")) t = new TextDecoder("windows-1252").decode(bytes);
    return parsePriceGrid(csvToGrid(t));
  }
  return { articles: [], skipped: [], columns: [], error: "Kies een .csv- of .xlsx-bestand." };
}
