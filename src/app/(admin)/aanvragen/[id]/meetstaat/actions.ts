"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseMeetstaat, suggestMapping, type Cell, type Grid, type MeetstaatMapping } from "@/lib/meetstaat/parse";
import { readWorkbook, type SheetGrid } from "@/lib/meetstaat/read-xlsx";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LETTER = /^[A-Z]{1,3}$/;
const MAX_XLSX_BYTES = 50 * 1024 * 1024;
const CHUNK = 200;

export type SheetData = { name: string; grid: Grid; mapping: MeetstaatMapping };
export type ReadResult = { sheets: SheetData[]; fileName: string } | { error: string };

const empty = (c: Cell | undefined) => c == null || (typeof c === "string" && c.trim() === "");

/** Drops trailing empty rows and columns so the browser gets a compact grid. */
function trimGrid(grid: Grid): Grid {
  let rows = grid.length;
  while (rows > 0 && grid[rows - 1].every(empty)) rows--;
  let cols = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = grid[r].length - 1; c >= cols; c--) {
      if (!empty(grid[r][c])) {
        cols = c + 1;
        break;
      }
    }
  }
  return grid.slice(0, rows).map((row) => Array.from({ length: cols }, (_, c) => row[c] ?? null));
}

async function loadSheets(documentId: string): Promise<{ sheets: SheetGrid[]; fileName: string; requestId: string } | { error: string }> {
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("request_documents")
    .select("request_id, file_name, storage_path, size_bytes")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc) return { error: "Dit document bestaat niet meer." };
  if (!/\.xlsx$/i.test(doc.file_name)) return { error: "Kies een Excelbestand (.xlsx)." };
  if (doc.size_bytes != null && doc.size_bytes > MAX_XLSX_BYTES) return { error: "Dit bestand is te groot om te lezen." };

  const { data: blob, error } = await supabase.storage.from("dossiers").download(doc.storage_path);
  if (error || !blob) return { error: "Het bestand kon niet worden opgehaald." };
  try {
    const sheets = await readWorkbook(new Uint8Array(await blob.arrayBuffer()));
    if (sheets.length === 0) return { error: "Dit Excelbestand bevat geen werkbladen." };
    return { sheets, fileName: doc.file_name, requestId: doc.request_id };
  } catch {
    return { error: "Het Excelbestand kon niet worden gelezen. Is het een geldig .xlsx-bestand?" };
  }
}

export async function readMeetstaat(documentId: string): Promise<ReadResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(documentId)) return { error: "Dit document bestaat niet." };

  const loaded = await loadSheets(documentId);
  if ("error" in loaded) return loaded;
  const sheets = loaded.sheets.map((s) => {
    const grid = trimGrid(s.grid);
    return { name: s.name, grid, mapping: suggestMapping(grid) };
  });
  return { sheets, fileName: loaded.fileName };
}

function cleanMapping(m: MeetstaatMapping): MeetstaatMapping | null {
  const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 100000 ? v : null);
  const letter = (v: unknown) => (typeof v === "string" && LETTER.test(v) ? v : null);
  const letters = (v: unknown) => (Array.isArray(v) ? v.map(letter).filter((x): x is string => !!x) : []);
  if (!m || typeof m !== "object") return null;
  const headerRow = int(m.headerRow);
  const firstDataRow = int(m.firstDataRow);
  if (headerRow == null || firstDataRow == null) return null;
  return {
    headerRow,
    firstDataRow,
    lastDataRow: int(m.lastDataRow),
    position: letters(m.position),
    description: letters(m.description),
    quantity: letter(m.quantity),
    unit: letter(m.unit),
    meetcode: letter(m.meetcode),
    unitPrice: letter(m.unitPrice),
    level: letter(m.level),
  };
}

export async function importMeetstaat(
  requestId: string,
  documentId: string,
  sheetName: string,
  mappingInput: MeetstaatMapping,
): Promise<{ error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(requestId) || !UUID.test(documentId)) return { error: "Importeren is mislukt." };
  const mapping = cleanMapping(mappingInput);
  if (!mapping) return { error: "De kolomkeuze klopt niet. Controleer de rijen en kolommen." };
  if (mapping.position.length === 0 || mapping.description.length === 0 || !mapping.quantity) {
    return { error: "Kies minstens een kolom voor positienummer, omschrijving en hoeveelheid." };
  }

  const loaded = await loadSheets(documentId);
  if ("error" in loaded) return loaded;
  if (loaded.requestId !== requestId) return { error: "Dit document hoort niet bij deze aanvraag." };
  const sheet = loaded.sheets.find((s) => s.name === sheetName);
  if (!sheet) return { error: "Dat werkblad bestaat niet in het bestand." };

  // Double submit guard: the same document was imported seconds ago.
  const since = new Date(Date.now() - 30_000).toISOString();
  const { data: recent } = await supabase.from("meetstaat_imports").select("id").eq("document_id", documentId).gte("created_at", since).limit(1);
  if (recent && recent.length > 0) return { error: "Deze meetstaat is net al geïmporteerd. Even geduld." };

  const parsed = parseMeetstaat(sheet.grid, mapping);
  if (parsed.lines.length === 0) return { error: "Met deze kolomkeuze zijn geen lijnen gevonden." };

  const [{ data: settings }, { data: existing }] = await Promise.all([
    supabase
      .from("company_settings")
      .select("default_vat_rate, quote_validity_days, margin_materiaal, margin_arbeid, margin_onderaanneming, margin_materieel")
      .maybeSingle(),
    supabase
      .from("quotes")
      .select("id, version")
      .eq("request_id", requestId)
      .order("version", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  const latest = existing?.[0];

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + (settings?.quote_validity_days ?? 30));

  const { data: quote, error: quoteError } = await supabase
    .from("quotes")
    .insert({
      request_id: requestId,
      kind: "basis",
      version: (latest?.version ?? 0) + 1,
      previous_version_id: latest?.id ?? null,
      created_by: user.id,
      vat_rate: settings?.default_vat_rate ?? 21,
      valid_until: validUntil.toISOString().slice(0, 10),
      margin_materiaal: settings?.margin_materiaal ?? null,
      margin_arbeid: settings?.margin_arbeid ?? null,
      margin_onderaanneming: settings?.margin_onderaanneming ?? null,
      margin_materieel: settings?.margin_materieel ?? null,
    })
    .select("id")
    .single();
  if (quoteError || !quote) return { error: "De offerte kon niet worden aangemaakt." };

  const undo = async (message: string) => {
    await supabase.from("quotes").delete().eq("id", quote.id);
    return { error: message };
  };

  const { data: imp, error: impError } = await supabase
    .from("meetstaat_imports")
    .insert({
      quote_id: quote.id,
      document_id: documentId,
      file_name: loaded.fileName,
      sheet_name: sheetName,
      mapping,
      line_count: parsed.lines.length,
    })
    .select("id")
    .single();
  if (impError || !imp) return undo("De import kon niet worden opgeslagen.");

  // Ids are made here so a line can point to its parent before anything is inserted.
  const ids = parsed.lines.map(() => crypto.randomUUID());
  const rows = parsed.lines.map((l, i) => {
    const priced = l.kind === "post" && l.unitPrice != null;
    return {
      id: ids[i],
      quote_id: quote.id,
      position: i,
      name: l.description,
      line_type: l.kind === "titel" ? "titel" : l.kind === "tekst" ? "tekst" : priced ? "vrije_prijs" : "open",
      parent_line_id: l.parent != null ? ids[l.parent] : null,
      position_code: l.position,
      own_position: l.ownPosition,
      depth: l.depth,
      unit: l.unit,
      meetcode: l.meetcode,
      quantity: l.quantity,
      unit_price: priced ? l.unitPrice : null,
      source_row: l.row,
      import_id: imp.id,
    };
  });
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase.from("quote_lines").insert(rows.slice(i, i + CHUNK));
    if (error) return undo("De lijnen konden niet worden opgeslagen.");
  }

  // Only move forward: never pull a sent or approved request back.
  const { error: statusError } = await supabase
    .from("requests")
    .update({ status: "offerte_op_te_maken" })
    .eq("id", requestId)
    .in("status", ["nieuwe_aanvraag", "te_contacteren", "gecontacteerd"]);
  if (statusError) return undo("De aanvraag kon niet worden bijgewerkt.");

  revalidatePath("/aanvragen");
  revalidatePath(`/aanvragen/${requestId}`);
  revalidatePath("/pipeline");
  redirect(`/offertes/${quote.id}`);
}
