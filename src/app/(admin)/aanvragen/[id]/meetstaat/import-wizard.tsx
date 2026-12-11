"use client";

import { Check } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { FileDropzone } from "@/components/arc/file-dropzone/file-dropzone";
import { Input } from "@/components/arc/input/input";
import { Select } from "@/components/arc/select/select";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import ui from "@/components/ui/ui.module.css";
import { eur } from "@/lib/money";
import { colLetter, parseMeetstaat, type Grid, type MeetstaatMapping } from "@/lib/meetstaat/parse";
import { DROPZONE_MESSAGES, MAX_DOSSIER_BYTES, uploadDossierFile } from "../documents";
import { importMeetstaat, readMeetstaat, type SheetData } from "./actions";
import styles from "./meetstaat.module.css";

type Doc = { id: string; file_name: string };
type Cols = Pick<MeetstaatMapping, "position" | "description" | "quantity" | "unit" | "meetcode" | "unitPrice" | "level">;

const NONE = "__none";
const PREVIEW_ROWS = 40;
const STEPS = [
  { id: "file", label: "Bestand" },
  { id: "map", label: "Controle" },
];
const KIND_LABEL = { titel: "Titel", tekst: "Pro memorie", post: "Lijn" } as const;
const num = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 3 });

const colsOf = (m: MeetstaatMapping): Cols => ({
  position: m.position,
  description: m.description,
  quantity: m.quantity,
  unit: m.unit,
  meetcode: m.meetcode,
  unitPrice: m.unitPrice,
  level: m.level ?? null,
});

export function ImportWizard({ requestId, docs: initialDocs }: { requestId: string; docs: Doc[] }) {
  const [docs, setDocs] = useState(initialDocs);
  const [docId, setDocId] = useState(initialDocs[0]?.id ?? "");
  const [step, setStep] = useState(0);
  const [source, setSource] = useState<"bestaand" | "nieuw">(initialDocs.length > 0 ? "bestaand" : "nieuw");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [loadedDoc, setLoadedDoc] = useState("");
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [cols, setCols] = useState<Cols>({ position: [], description: [], quantity: null, unit: null, meetcode: null, unitPrice: null, level: null });
  const [rows, setRows] = useState({ header: "1", first: "2", last: "" });
  const [importing, startImport] = useTransition();

  const sheet = sheets[sheetIdx];
  const grid: Grid = useMemo(() => sheet?.grid ?? [], [sheet]);

  const mapping: MeetstaatMapping = useMemo(() => {
    const headerRow = Math.max(1, parseInt(rows.header, 10) || 1);
    const firstDataRow = Math.max(1, parseInt(rows.first, 10) || headerRow + 1);
    const last = parseInt(rows.last, 10);
    return { headerRow, firstDataRow, lastDataRow: last >= firstDataRow ? last : null, ...cols };
  }, [rows, cols]);

  const result = useMemo(() => (grid.length ? parseMeetstaat(grid, mapping) : null), [grid, mapping]);

  const width = useMemo(() => grid.reduce((n, r) => Math.max(n, r.length), 0), [grid]);
  const colOptions = useMemo(
    () =>
      Array.from({ length: width }, (_, c) => {
        const header = grid[mapping.headerRow - 1] ?? [];
        const h = String(header[c] ?? "").replace(/\s+/g, " ").trim();
        return { value: colLetter(c), label: h ? `${colLetter(c)} · ${h.length > 32 ? `${h.slice(0, 31)}…` : h}` : colLetter(c) };
      }),
    [width, grid, mapping.headerRow],
  );
  const singleOptions = [{ value: NONE, label: "Niet gebruiken" }, ...colOptions];

  function applySheet(list: SheetData[], idx: number) {
    const s = list[idx];
    setSheetIdx(idx);
    setCols(colsOf(s.mapping));
    setRows({ header: String(s.mapping.headerRow), first: String(s.mapping.firstDataRow), last: s.mapping.lastDataRow ? String(s.mapping.lastDataRow) : "" });
  }

  async function load(id: string) {
    setError("");
    setReading(true);
    const r = await readMeetstaat(id);
    setReading(false);
    if ("error" in r) {
      setError(r.error);
      return;
    }
    setSheets(r.sheets);
    setLoadedDoc(id);
    // Start on the first sheet that suggests real lines, else the first sheet.
    const best = Math.max(0, r.sheets.findIndex((s) => s.grid.length > s.mapping.firstDataRow && s.mapping.quantity));
    applySheet(r.sheets, best);
    setStep(1);
  }

  function toggle(key: "position" | "description", letter: string, on: boolean) {
    setCols((c) => {
      const next = on ? [...c[key], letter] : c[key].filter((l) => l !== letter);
      return { ...c, [key]: next.sort((a, b) => a.length - b.length || a.localeCompare(b)) };
    });
  }

  const single = (key: "quantity" | "unit" | "meetcode" | "unitPrice" | "level", label: string, description?: string) => (
    <Select
      label={label}
      description={description}
      options={singleOptions}
      value={cols[key] ?? NONE}
      onValueChange={(v) => setCols((c) => ({ ...c, [key]: v === NONE ? null : v }))}
    />
  );

  const ready = mapping.position.length > 0 && mapping.description.length > 0 && !!mapping.quantity && !!result && result.lines.length > 0;
  const docName = docs.find((d) => d.id === loadedDoc)?.file_name;

  function runImport() {
    setError("");
    startImport(async () => {
      const r = await importMeetstaat(requestId, loadedDoc, sheet.name, mapping);
      if (r?.error) setError(r.error);
    });
  }

  return (
    <div className={styles.wizard}>
      <ol className={styles.steps} aria-label="Stappen van de import">
        {STEPS.map((st, i) => (
          <li key={st.id} className={styles.stepItem} data-state={i < step ? "done" : i === step ? "current" : "todo"} aria-current={i === step ? "step" : undefined}>
            {i < step ? (
              <button type="button" className={styles.stepBtn} onClick={() => setStep(i)}>
                <span className={styles.stepDot} aria-hidden="true"><Check size={14} strokeWidth={2} /></span>
                <span className={styles.stepLabel}>{st.label}</span>
              </button>
            ) : (
              <span className={styles.stepBtn}>
                <span className={styles.stepDot} aria-hidden="true">{i + 1}</span>
                <span className={styles.stepLabel}>{st.label}</span>
              </span>
            )}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className={ui.card}>
          <div className={ui.formStack}>
            {docs.length > 0 && (
              <SegmentedControl
                label="Bron van de meetstaat"
                fullWidth
                options={[{ value: "bestaand", label: "Bestaand bestand" }, { value: "nieuw", label: "Nieuw bestand" }]}
                value={source}
                onValueChange={(v) => setSource(v as "bestaand" | "nieuw")}
              />
            )}
            {source === "bestaand" && docs.length > 0 ? (
              <>
                <Select
                  label="Meetstaat van deze aanvraag"
                  options={docs.map((d) => ({ value: d.id, label: d.file_name }))}
                  value={docId}
                  onValueChange={setDocId}
                />
                <div className={ui.formActions}>
                  <Button type="button" loading={reading} disabled={!docId} onClick={() => load(docId)}>Dit bestand lezen</Button>
                </div>
              </>
            ) : (
              <FileDropzone
                label="Upload een meetstaat"
                description="Sleep een Excelbestand hierheen of kies er een op je apparaat. Het komt ook in de documenten van de aanvraag."
                note="Alleen .xlsx, maximaal 50 MB."
                dropLabel="Laat los om te uploaden"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                multiple={false}
                maxFiles={1}
                maxSize={MAX_DOSSIER_BYTES}
                messages={{ ...DROPZONE_MESSAGES, notAccepted: (n) => `${n} is geen Excelbestand (.xlsx).`, tooMany: () => "Kies één bestand." }}
                onUpload={async (item, { onProgress }) => {
                  if (!item.file) throw new Error("Bestand niet gevonden.");
                  onProgress(10);
                  const r = await uploadDossierFile(requestId, item.file, "meetstaat");
                  const newId = r.id;
                  if (r.error || !newId) throw new Error(r.error ?? "Uploaden is mislukt.");
                  onProgress(100);
                  setDocs((d) => [{ id: newId, file_name: item.name }, ...d]);
                  setDocId(newId);
                  await load(newId);
                }}
              />
            )}
            {error && <p role="alert" className={ui.error}>{error}</p>}
          </div>
        </div>
      )}

      {step === 1 && sheet && (
        <div className={styles.mapStack}>
          <section className={ui.card}>
            <div className={ui.formStack}>
              <p className={styles.fileLine}>
                {docName ?? "Meetstaat"}
                <span className={ui.muted}> · {sheets.length === 1 ? "1 werkblad" : `${sheets.length} werkbladen`}</span>
              </p>
              <Select
                label="Werkblad"
                options={sheets.map((s, i) => ({ value: String(i), label: s.name }))}
                value={String(sheetIdx)}
                onValueChange={(v) => applySheet(sheets, Number(v))}
              />
              <div className={styles.rowsGrid}>
                <Input label="Kopregel" type="number" min={1} inputMode="numeric" value={rows.header} onChange={(e) => setRows((r) => ({ ...r, header: e.target.value }))} />
                <Input label="Eerste lijn" type="number" min={1} inputMode="numeric" value={rows.first} onChange={(e) => setRows((r) => ({ ...r, first: e.target.value }))} />
                <Input label="Laatste lijn" description="Leeg laten voor tot het einde." type="number" min={1} inputMode="numeric" value={rows.last} onChange={(e) => setRows((r) => ({ ...r, last: e.target.value }))} />
              </div>
            </div>
          </section>

          <section className={ui.card}>
            <div className={ui.formStack}>
              <fieldset className={styles.multi}>
                <legend className={styles.legend}>Positienummer</legend>
                <p className={styles.hint}>Kies één of meer kolommen. Het laatst gevulde postnummer telt.</p>
                <div className={styles.checks}>
                  {colOptions.map((o) => (
                    <Checkbox key={o.value} label={o.label} checked={cols.position.includes(o.value)} onCheckedChange={(v) => toggle("position", o.value, v === true)} />
                  ))}
                </div>
              </fieldset>
              <fieldset className={styles.multi}>
                <legend className={styles.legend}>Omschrijving</legend>
                <p className={styles.hint}>Meerdere kolommen worden samengevoegd met &quot; / &quot;.</p>
                <div className={styles.checks}>
                  {colOptions.map((o) => (
                    <Checkbox key={o.value} label={o.label} checked={cols.description.includes(o.value)} onCheckedChange={(v) => toggle("description", o.value, v === true)} />
                  ))}
                </div>
              </fieldset>
              <div className={styles.selects}>
                {single("quantity", "Hoeveelheid")}
                {single("unit", "Eenheid")}
                {single("meetcode", "Aard (meetcode)")}
                {single("unitPrice", "Eenheidsprijs")}
                {single("level", "Niveau (optioneel)", "Kolom met het hiërarchieniveau, als die er is.")}
              </div>
            </div>
          </section>

          <section className={styles.block} aria-labelledby="ms-data">
            <h2 id="ms-data" className={styles.blockTitle}>Gegevens uit het bestand</h2>
            <p className={styles.hint}>De eerste {PREVIEW_ROWS} lijnen. De gekozen kolommen zijn gemarkeerd.</p>
            <DataPreview grid={grid} mapping={mapping} width={width} />
          </section>

          <section className={styles.block} aria-labelledby="ms-result">
            <h2 id="ms-result" className={styles.blockTitle}>Zo wordt de offerte opgebouwd</h2>
            {result && (
              <>
                <p className={styles.counts} role="status">
                  {result.counts.post} lijnen met hoeveelheid, {result.counts.tekst} pro memorie, {result.counts.titel} titels, {result.counts.priced} met prijs.
                </p>
                {result.warnings.length > 0 && (
                  <ul className={styles.warnings}>
                    {result.warnings.slice(0, 5).map((w) => <li key={w}>{w}</li>)}
                    {result.warnings.length > 5 && <li>En nog {result.warnings.length - 5} meldingen.</li>}
                  </ul>
                )}
                {result.lines.length === 0 ? (
                  <p className={ui.muted}>Met deze kolomkeuze zijn nog geen lijnen gevonden.</p>
                ) : (
                  <div className={styles.scroll}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">Positie</th>
                          <th scope="col">Omschrijving</th>
                          <th scope="col">Aard</th>
                          <th scope="col">Eenheid</th>
                          <th scope="col" className={styles.right}>Hoeveelheid</th>
                          <th scope="col" className={styles.right}>Prijs</th>
                          <th scope="col">Soort</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.lines.map((l) => (
                          <tr key={l.row} className={l.kind === "titel" ? styles.titleRow : undefined}>
                            <td className={styles.nowrap}>{l.ownPosition ? l.position : ""}</td>
                            <td><span className={styles.indent} style={{ paddingInlineStart: `${Math.max(0, l.depth - 1) * 16}px` }}>{l.description}</span></td>
                            <td>{l.meetcode ?? ""}</td>
                            <td>{l.unit ?? ""}</td>
                            <td className={`${styles.right} ${ui.num}`}>{l.quantity != null ? num.format(l.quantity) : ""}</td>
                            <td className={`${styles.right} ${ui.num}`}>{l.unitPrice != null ? eur.format(l.unitPrice) : ""}</td>
                            <td><Badge size="sm" tone={l.kind === "titel" ? "neutral" : l.kind === "tekst" ? "warning" : "info"}>{KIND_LABEL[l.kind]}</Badge></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>

          {error && <p role="alert" className={ui.error}>{error}</p>}
          <div className={ui.formActions}>
            <Button type="button" variant="ghost" onClick={() => setStep(0)}>Ander bestand kiezen</Button>
            <Button type="button" loading={importing} disabled={!ready || importing} onClick={runImport}>
              Importeren als nieuwe offerte
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function DataPreview({ grid, mapping, width }: { grid: Grid; mapping: MeetstaatMapping; width: number }) {
  const mapped = new Set<string>([
    ...mapping.position,
    ...mapping.description,
    ...[mapping.quantity, mapping.unit, mapping.meetcode, mapping.unitPrice, mapping.level].filter((x): x is string => !!x),
  ]);
  const from = mapping.firstDataRow - 1;
  const slice = grid.slice(from, from + PREVIEW_ROWS);
  const letters = Array.from({ length: width }, (_, c) => colLetter(c));
  if (slice.length === 0) return <p className={ui.muted}>Geen rijen vanaf de eerste lijn.</p>;
  return (
    <div className={styles.scroll}>
      <table className={`${styles.table} ${styles.preview}`}>
        <thead>
          <tr>
            <th scope="col" className={styles.rowNo}>Rij</th>
            {letters.map((l, c) => (
              <th key={l} scope="col" className={mapped.has(l) ? styles.mapped : undefined}>
                {l}
                <span className={styles.headText}>{String(grid[mapping.headerRow - 1]?.[c] ?? "")}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slice.map((row, i) => (
            <tr key={from + i}>
              <td className={styles.rowNo}>{from + i + 1}</td>
              {letters.map((l, c) => (
                <td key={l} className={mapped.has(l) ? styles.mapped : undefined} title={String(row[c] ?? "")}>{row[c] ?? ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
