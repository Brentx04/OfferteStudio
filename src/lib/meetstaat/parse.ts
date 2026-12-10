// Meetstaat parser: turns a sheet (a grid of cell values) plus a column mapping into
// quote lines with position number, hierarchy and status. Pure, no dependencies, so it
// runs on the server, in the browser preview and in tests.

export type Cell = string | number | null;
export type Grid = Cell[][]; // grid[rowIndex][colIndex], row 0 = Excel row 1, col 0 = column A

export type MeetstaatMapping = {
  headerRow: number; // 1-based Excel row with the column titles
  firstDataRow: number; // 1-based
  lastDataRow?: number | null; // 1-based, inclusive; empty = up to the last line
  position: string[]; // column letters; the last one holding a post number wins
  description: string[]; // column letters; non-empty values joined with " / "
  quantity: string | null;
  unit: string | null;
  meetcode: string | null; // aard van de opmeting: FH, VH, PM, G.P.
  unitPrice: string | null;
  level?: string | null; // optional column with the hierarchy level (layout A, column A)
};

export type LineKind = "titel" | "tekst" | "post";

export type ParsedLine = {
  row: number; // 1-based Excel row
  kind: LineKind; // titel = heading, tekst = pro memorie, post = line with a quantity
  position: string | null; // own post number, or inherited from the post above
  ownPosition: boolean;
  description: string;
  meetcode: string | null;
  unit: string | null;
  quantity: number | null;
  unitPrice: number | null;
  depth: number; // 1 = hoofdstuk
  parent: number | null; // index into the returned array
};

export type ParseResult = {
  lines: ParsedLine[];
  counts: { titel: number; tekst: number; post: number; priced: number };
  warnings: string[];
};

/** Column letter (A, B, …, AA) to 0-based index. */
export function colIndex(letter: string): number {
  let n = 0;
  for (const ch of letter.trim().toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** 0-based index to column letter. */
export function colLetter(index: number): string {
  let s = "";
  let n = index + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const POST_NUMBER = /^\d{1,3}(\.\d{1,4})*\.?$/;
const PRO_MEMORIE = /^p\.?\s*m\.?$/i;

const text = (v: Cell | undefined): string => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());

/** Number from a cell: accepts numbers and Belgian/English decimal strings; dashes and text are null. */
export function toNumber(v: Cell | undefined): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = v.trim().replace(/\s/g, "");
  if (!s || /^-+$/.test(s)) return null;
  // Belgian "1.234,56" (both separators, comma last) → 1234.56; "1,5" → 1.5; "1,234.5" → 1234.5.
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  const normalised =
    lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const n = Number(normalised);
  return Number.isFinite(n) ? n : null;
}

const cellAt = (row: Cell[] | undefined, letter: string | null | undefined): Cell =>
  letter && row ? (row[colIndex(letter)] ?? null) : null;

/** Depth of a post number: "71.11.100." → 3, "70." → 1. */
export function positionDepth(pos: string): number {
  return pos.split(".").filter(Boolean).length;
}

export function parseMeetstaat(grid: Grid, mapping: MeetstaatMapping): ParseResult {
  const warnings: string[] = [];
  const start = Math.max(1, mapping.firstDataRow);
  const end = Math.min(grid.length, mapping.lastDataRow ?? grid.length);

  type Raw = Omit<ParsedLine, "depth" | "parent"> & { level: number | null };
  const raw: Raw[] = [];
  let lastPosition: string | null = null;

  for (let r = start; r <= end; r++) {
    const row = grid[r - 1];
    if (!row) continue;

    // Post number: the last position column holding something that looks like a post number.
    // Text in a position column (a chapter title in layout B) counts as description.
    let ownPos: string | null = null;
    const extraText: string[] = [];
    for (const col of mapping.position) {
      const v = text(cellAt(row, col));
      if (!v) continue;
      if (POST_NUMBER.test(v)) ownPos = v;
      else extraText.push(v);
    }
    const descParts = [...extraText, ...mapping.description.map((c) => text(cellAt(row, c))).filter(Boolean)];
    // The same text in two columns (a merged-looking cell) is kept once.
    const description = descParts.filter((p, i) => descParts.indexOf(p) === i).join(" / ");

    const qtyCell = cellAt(row, mapping.quantity);
    const unit = text(cellAt(row, mapping.unit)) || null;
    const meetcodeRaw = text(cellAt(row, mapping.meetcode)) || null;
    const quantity = toNumber(qtyCell);
    const levelValue = toNumber(cellAt(row, mapping.level));

    if (!ownPos && !description && quantity == null && !unit && !meetcodeRaw) continue; // empty row

    const isProMemorie =
      [meetcodeRaw, unit].some((v) => v != null && PRO_MEMORIE.test(v)) || text(qtyCell) === "-";
    const kind: LineKind = quantity != null && quantity > 0 && !isProMemorie ? "post" : isProMemorie ? "tekst" : "titel";

    if (ownPos) lastPosition = ownPos;
    const position = ownPos ?? lastPosition;

    // Pro memorie without its own code takes the code from the unit column (layout B: "P.M.").
    const meetcode = meetcodeRaw ?? (isProMemorie && unit && PRO_MEMORIE.test(unit) ? unit : null);
    const unitPrice = kind === "post" ? toNumber(cellAt(row, mapping.unitPrice)) : null;

    if (!description && kind !== "titel") warnings.push(`Rij ${r} heeft geen omschrijving.`);

    raw.push({
      row: r,
      kind,
      position,
      ownPosition: !!ownPos,
      description: description || (position ?? ""),
      meetcode,
      unit: kind === "titel" ? null : unit,
      quantity: kind === "post" ? quantity : null,
      unitPrice: unitPrice != null && unitPrice > 0 ? unitPrice : null,
      level: levelValue,
    });
  }

  // Titles after the last real line (totals at the bottom of layout B) are not part of the meetstaat.
  let lastLine = raw.length - 1;
  while (lastLine >= 0 && raw[lastLine].kind === "titel") lastLine--;
  const kept = raw.slice(0, lastLine + 1);

  // Hierarchy: from the level column when mapped, else from the post number. A row without
  // its own post number sits one level below the post it inherits from.
  const lines: ParsedLine[] = [];
  const stack: { depth: number; index: number }[] = [];
  let lastOwnDepth = 0;
  for (const r of kept) {
    let depth: number;
    if (r.level != null && mapping.level) depth = Math.min(10, Math.max(1, Math.round(r.level)));
    else if (r.ownPosition && r.position) depth = positionDepth(r.position);
    else depth = lastOwnDepth + 1;
    if (r.ownPosition) lastOwnDepth = depth;

    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack.length ? stack[stack.length - 1].index : null;
    const { level: _level, ...rest } = r;
    void _level;
    lines.push({ ...rest, depth, parent });
    if (r.kind === "titel") stack.push({ depth, index: lines.length - 1 });
  }

  const counts = {
    titel: lines.filter((l) => l.kind === "titel").length,
    tekst: lines.filter((l) => l.kind === "tekst").length,
    post: lines.filter((l) => l.kind === "post").length,
    priced: lines.filter((l) => l.kind === "post" && l.unitPrice != null).length,
  };
  return { lines, counts, warnings };
}

/** Guesses a mapping from the header names; the import screen shows it for the user to correct. */
export function suggestMapping(grid: Grid): MeetstaatMapping {
  const norm = (v: Cell) => text(v).toLowerCase();
  // Header row: the first row in the top 15 with at least three known column names.
  const known = /^(hfdstk|rubriek|artikel|post|postnr|nr|omschrijving|hoev|hoeveelheid.*|eh|eenheid|aard|meetchar|meetcode|e\.?p\.?|eenheidsprijs|totaal|subtotaal|kop \d)$/;
  let headerRow = 1;
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const hits = (grid[r] ?? []).filter((c) => known.test(norm(c))).length;
    if (hits >= 3) {
      headerRow = r + 1;
      break;
    }
  }
  const header = (grid[headerRow - 1] ?? []).map(norm);
  const find = (re: RegExp) => {
    const i = header.findIndex((h) => re.test(h));
    return i >= 0 ? colLetter(i) : null;
  };
  const findAll = (re: RegExp) => header.map((h, i) => (re.test(h) ? colLetter(i) : null)).filter((x): x is string => !!x);

  const position = findAll(/^(hfdstk|rubriek|artikel|post|postnr|nr)$/);
  const quantity = find(/^hoeveelheid totaal$/) ?? find(/^(hoev|hoeveelheid)$/);
  const unit = find(/^(eh|eenheid)$/) ?? find(/^meetcode$/);
  const meetcode = find(/^(aard|meetchar)$/);
  const unitPrice = find(/^(e\.?p\.?|eenheidsprijs)$/);
  let description = findAll(/^(omschrijving|kop \d)$/);

  // Layout B has no header above the post number and descriptions: use the columns left of the
  // quantity that hold text in the data rows.
  if (position.length === 0 || description.length === 0) {
    const qIdx = quantity ? colIndex(quantity) : header.length;
    const sample = grid.slice(headerRow, headerRow + 40);
    const textCols: number[] = [];
    const postCols: number[] = [];
    for (let c = 0; c < qIdx; c++) {
      const vals = sample.map((r) => text(r?.[c] ?? null)).filter(Boolean);
      if (!vals.length) continue;
      const posShare = vals.filter((v) => POST_NUMBER.test(v)).length / vals.length;
      if (posShare >= 0.5) postCols.push(c);
      else textCols.push(c);
    }
    if (position.length === 0) position.push(...postCols.map(colLetter));
    if (description.length === 0) description = textCols.filter((c) => !postCols.includes(c)).slice(0, 2).map(colLetter);
  }

  // Level column: an untitled first column, not used as position, filled on (almost) every data
  // row with small whole numbers 1 to 9 (layout A). Layout B's chapter numbers fail this test.
  let level: string | null = null;
  if (header[0] === "" && !position.includes("A")) {
    const sample = grid.slice(headerRow, headerRow + 60).filter((r) => r?.some((c) => text(c ?? null)));
    const vals = sample.map((r) => text(r?.[0] ?? null));
    const levels = vals.filter((v) => /^[1-9]$/.test(v)).length;
    if (sample.length && levels / sample.length >= 0.9) level = "A";
  }

  return {
    headerRow,
    firstDataRow: headerRow + 1,
    lastDataRow: null,
    position,
    description,
    quantity,
    unit,
    meetcode,
    unitPrice,
    level,
  };
}
