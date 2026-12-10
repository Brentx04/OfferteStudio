// Reads an Excel workbook into plain grids for the meetstaat parser. Formula cells give their
// stored result, so the parser sees the same numbers Excel shows.
import ExcelJS from "exceljs";
import type { Cell, Grid } from "./parse";

export type SheetGrid = { name: string; grid: Grid; bold: boolean[] };

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v == null) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) {
      const r = (v as { result?: unknown }).result;
      return typeof r === "number" || typeof r === "string" ? r : null;
    }
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join("");
    if ("text" in v) return String((v as { text: unknown }).text ?? "");
  }
  return null;
}

export async function readWorkbook(data: ArrayBuffer | Uint8Array): Promise<SheetGrid[]> {
  const wb = new ExcelJS.Workbook();
  // exceljs types expect a Node Buffer; a Uint8Array works at runtime in Node and the browser.
  await wb.xlsx.load(data as unknown as ArrayBuffer);
  // Caps against crafted files that declare huge sheet dimensions: a meetstaat is a few hundred rows.
  const MAX_SHEETS = 20;
  const MAX_ROWS = 20000;
  const MAX_COLS = 100;
  return wb.worksheets.slice(0, MAX_SHEETS).map((ws) => {
    const grid: Grid = [];
    const bold: boolean[] = [];
    const cols = Math.min(ws.columnCount, MAX_COLS);
    const rows = Math.min(ws.rowCount, MAX_ROWS);
    for (let r = 1; r <= rows; r++) {
      const row = ws.getRow(r);
      const cells: Cell[] = [];
      let anyBold = false;
      for (let c = 1; c <= cols; c++) {
        const cell = row.getCell(c);
        cells.push(cellValue(cell.value));
        if (cell.font?.bold && cell.value != null) anyBold = true;
      }
      grid.push(cells);
      bold.push(anyBold);
    }
    return { name: ws.name, grid, bold };
  });
}
