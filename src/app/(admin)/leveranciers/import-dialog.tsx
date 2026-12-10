"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { FileDropzone } from "@/components/arc/file-dropzone/file-dropzone";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { eur } from "@/lib/money";
import { parsePriceFile, type PriceListResult } from "@/lib/suppliers/parse-price-list";
import ui from "@/components/ui/ui.module.css";
import styles from "./leveranciers.module.css";
import { importArticleChunk, recalcForArticles } from "./actions";

const MAX_BYTES = 4 * 1024 * 1024;
const CHUNK = 400;
const PREVIEW_ROWS = 8;
const offertes = (n: number) => `${n} ${n === 1 ? "offerte" : "offertes"} in opmaak herberekend`;

// The file is read in the browser and only the parsed rows go to the server, in small chunks,
// so file size never runs into the request limit of a server action.
export function ImportDialog({ supplierId, supplierName }: { supplierId: string; supplierName: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<PriceListResult>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [dropKey, setDropKey] = useState(0);
  const { toast } = useToastStack();

  function reset() {
    setResult(undefined);
    setError(undefined);
    setDropKey((k) => k + 1);
  }

  async function onFiles(files: File[]) {
    setResult(undefined);
    setError(undefined);
    const file = files[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("Het bestand is groter dan 4 MB. Splits de lijst op in kleinere bestanden.");
    const parsed = await parsePriceFile(file.name, new Uint8Array(await file.arrayBuffer()));
    if (parsed.error) setError(parsed.error);
    else if (parsed.articles.length === 0) setError("Er staan geen bruikbare rijen in het bestand.");
    else setResult(parsed);
  }

  async function run() {
    if (!result) return;
    setBusy(true);
    setError(undefined);
    let created = 0, updated = 0;
    const changed: string[] = [];
    for (let i = 0; i < result.articles.length; i += CHUNK) {
      const res = await importArticleChunk(supplierId, result.articles.slice(i, i + CHUNK));
      if (res.error) {
        setBusy(false);
        return setError(`${res.error}${i > 0 ? ` De eerste ${i} rijen zijn al verwerkt.` : ""}`);
      }
      created += res.created ?? 0;
      updated += res.updated ?? 0;
      changed.push(...(res.changedIds ?? []));
    }
    const recalc = await recalcForArticles(changed);
    setBusy(false);
    setOpen(false);
    reset();
    const parts = [`${created} nieuw`, `${updated} bijgewerkt`];
    if (recalc.error) toast({ type: "warning", title: "Prijzen geïmporteerd", description: recalc.error });
    else toast({ type: "success", title: "Prijzen geïmporteerd", description: `${parts.join(", ")}. ${offertes(recalc.quotes ?? 0)}.` });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { setOpen(o); if (!o) reset(); } }}>
      <DialogTrigger asChild>
        <Button variant="secondary"><Upload size={16} strokeWidth={1.75} aria-hidden="true" /> Prijslijst importeren</Button>
      </DialogTrigger>
      <DialogContent title="Prijslijst importeren" description={`Upload een CSV- of Excelbestand met artikels van ${supplierName}. Bestaande artikelnummers krijgen de nieuwe prijs.`}>
        <div className={ui.formStack}>
          <FileDropzone
            key={dropKey}
            accept=".csv,.txt,.xlsx"
            multiple={false}
            maxSize={MAX_BYTES}
            label="Kies een prijslijst"
            description="Sleep een bestand hierheen of kies er een op je toestel"
            note="CSV of Excel, maximaal 4 MB. Kolommen: artikelnummer, omschrijving, fabrikant, eenheid, prijs, datum."
            dropLabel="Laat los om te kiezen"
            onFilesChange={onFiles}
            messages={{
              notAccepted: (name) => `${name} is geen CSV- of Excelbestand.`,
              someRejected: "Sommige bestanden zijn niet toegevoegd omdat het type niet past.",
              tooMany: () => "Je kunt één bestand tegelijk importeren.",
              tooLarge: (size) => `Het bestand is groter dan ${size}.`,
              failed: "Mislukt: ",
              uploadFailed: "Bestand lezen mislukt",
              remove: "Verwijderen",
              removeAria: (name) => `${name} verwijderen`,
              added: (n) => `${n} bestand toegevoegd`,
              removed: (name) => `${name} verwijderd`,
              listLabel: "Gekozen bestand",
            }}
          />

          {error && <p role="alert" className={ui.error}>{error}</p>}

          {result && (
            <>
              <p className={styles.summary}>
                {result.articles.length} artikels klaar om te importeren
                {result.skipped.length > 0 ? `, ${result.skipped.length} rijen overgeslagen` : ""}. Herkende kolommen: {result.columns.join(", ").toLowerCase()}.
              </p>
              <div className={styles.previewWrap}>
                <table className={styles.previewTable}>
                  <thead>
                    <tr><th scope="col">Artikelnummer</th><th scope="col">Omschrijving</th><th scope="col">Eenheid</th><th scope="col">Prijs</th><th scope="col">Datum</th></tr>
                  </thead>
                  <tbody>
                    {result.articles.slice(0, PREVIEW_ROWS).map((a) => (
                      <tr key={a.article_number}>
                        <td>{a.article_number}</td><td>{a.description}</td><td>{a.unit}</td><td>{eur.format(a.price)}</td><td>{a.price_date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.articles.length > PREVIEW_ROWS && <p className={styles.dropNote}>De eerste {PREVIEW_ROWS} van {result.articles.length} artikels.</p>}
              {result.skipped.length > 0 && (
                <ul className={styles.skipped} aria-label="Overgeslagen rijen">
                  {result.skipped.slice(0, 50).map((s, i) => <li key={i}>Rij {s.row}: {s.reason}</li>)}
                  {result.skipped.length > 50 && <li>en nog {result.skipped.length - 50} andere rijen</li>}
                </ul>
              )}
            </>
          )}

          <div className={ui.formActions}>
            <Button type="button" variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={busy}>Annuleren</Button>
            <Button type="button" onClick={run} loading={busy} disabled={!result}>Importeren</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
