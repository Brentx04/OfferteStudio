"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, ExternalLink, Printer, Receipt, Send, Upload } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { ButtonLink } from "@/components/ui/button-link";
import ui from "@/components/ui/ui.module.css";
import { createClient } from "@/lib/supabase/client";
import { parseQty, qtyText } from "@/lib/progress";
import { StatementTable, type TableLine } from "../../../statement-table";
import {
  approveByUpload,
  createApprovalUploadUrl,
  createInvoiceFromStatement,
  deleteStatement,
  getApprovalDocumentUrl,
  reopenStatement,
  saveStatementLines,
  submitStatement,
} from "../../../actions";
import styles from "./statement.module.css";

export type EditorStatement = {
  id: string;
  projectId: string;
  status: "concept" | "ingediend" | "goedgekeurd" | "afgekeurd";
  publicLink: string;
  approvalMethod: "browserlink" | "upload" | null;
  approvalNote: string | null;
  approvalFileName: string | null;
  invoiceId: string | null;
};

const initialText = (n: number) => (n > 0 ? qtyText(n) : "");
const MAX_BYTES = 50 * 1024 * 1024;

export function StatementEditor({ statement, lines }: { statement: EditorStatement; lines: TableLine[] }) {
  const router = useRouter();
  const { toast } = useToastStack();
  const fileRef = useRef<HTMLInputElement>(null);
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, initialText(l.current_qty)])));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [pending, start] = useTransition();

  const editable = statement.status === "concept";
  const invalid = lines.some((l) => {
    const t = (texts[l.id] ?? "").trim();
    return t !== "" && parseQty(t) === null;
  });
  const changed = lines.filter((l) => (parseQty(texts[l.id] ?? "") ?? 0) !== l.current_qty);
  const dirty = editable && changed.length > 0;

  function run(who: string, fn: () => Promise<{ ok?: true; error?: string } | void>, done?: string) {
    setError(undefined);
    setBusy(who);
    start(async () => {
      const r = await fn();
      setBusy(null);
      if (r && r.error) return setError(r.error);
      if (done) toast({ type: "success", title: done });
      router.refresh();
    });
  }

  async function save(): Promise<{ ok?: true; error?: string }> {
    if (invalid) return { error: "Controleer de ingevulde hoeveelheden. Gebruik cijfers met maximaal drie decimalen." };
    if (!dirty) return { ok: true };
    return saveStatementLines(statement.id, changed.map((l) => ({ id: l.id, current_qty: parseQty(texts[l.id] ?? "") ?? 0 })));
  }

  async function upload(file: File) {
    if (dirty) return { error: "Sla eerst je wijzigingen op." };
    if (file.size > MAX_BYTES) return { error: "Dit bestand is groter dan 50 MB. Kies een kleiner bestand." };
    const target = await createApprovalUploadUrl(statement.id, file.name);
    if ("error" in target) return { error: target.error };
    const { error: upError } = await createClient().storage.from("dossiers").uploadToSignedUrl(target.path, target.token, file, {
      contentType: file.type || undefined,
    });
    if (upError) return { error: "Uploaden is mislukt. Probeer het opnieuw." };
    return approveByUpload(statement.id, { path: target.path, fileName: file.name, sizeBytes: file.size, contentType: file.type || null });
  }

  const printHref = `/projecten/${statement.projectId}/vorderingsstaten/${statement.id}/afdruk`;

  const uploadButton = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) run("upload", () => upload(file), "Goedgekeurde staat geüpload");
        }}
      />
      <Button variant="secondary" loading={busy === "upload"} disabled={pending} onClick={() => fileRef.current?.click()}>
        <Upload size={16} strokeWidth={1.75} aria-hidden="true" /> Goedgekeurde staat uploaden
      </Button>
    </>
  );

  return (
    <div className={styles.root}>
      <div className={`${ui.card} ${styles.panel}`}>
        {statement.status === "concept" && (
          <>
            <p className={styles.text}>Vul per post de hoeveelheid van deze periode in. Daarna dien je de staat in bij de opdrachtgever, of je uploadt de al goedgekeurde, ondertekende staat.</p>
            <div className={styles.btnRow}>
              <Button variant="secondary" loading={busy === "save"} disabled={pending || !dirty} onClick={() => run("save", async () => { const r = await save(); setSaved(!r.error); return r; }, "Vorderingsstaat opgeslagen")}>
                <Check size={16} strokeWidth={1.75} aria-hidden="true" /> Opslaan
              </Button>
              <Button
                loading={busy === "submit"}
                disabled={pending}
                onClick={() => run("submit", async () => {
                  const saved = await save();
                  if (saved.error) return saved;
                  return submitStatement(statement.id);
                }, "Vorderingsstaat ingediend")}
              >
                <Send size={16} strokeWidth={1.75} aria-hidden="true" /> Indienen bij opdrachtgever
              </Button>
              {uploadButton}
              <Button variant="ghost" disabled={pending} onClick={() => setConfirmDelete(true)}>Verwijderen</Button>
            </div>
            {dirty && !error && <p role="status" className={ui.muted}>Niet opgeslagen wijzigingen</p>}
            {saved && !dirty && !error && <p role="status" className={ui.success}><Check size={14} strokeWidth={1.75} aria-hidden="true" /> Opgeslagen</p>}
          </>
        )}

        {statement.status === "ingediend" && (
          <>
            <p className={styles.text}>Ingediend. De opdrachtgever keurt de staat goed of af via deze link. Of upload de goedgekeurde, ondertekende staat zodra je die hebt.</p>
            <div className={styles.linkBox}>
              <code className={styles.code}>{statement.publicLink}</code>
              <div className={styles.btnRow}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(statement.publicLink);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    } catch {
                      setError("Kopiëren is niet gelukt. Selecteer de link en kopieer hem zelf.");
                    }
                  }}
                >
                  {copied ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={14} strokeWidth={1.75} aria-hidden="true" />}
                  {copied ? "Gekopieerd" : "Link kopiëren"}
                </Button>
                <ButtonLink href={statement.publicLink} size="sm" variant="ghost" target="_blank" rel="noopener noreferrer" aria-label="Openen (opent in een nieuw tabblad)">
                  <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" /> Openen
                </ButtonLink>
              </div>
            </div>
            <div className={styles.btnRow}>
              {uploadButton}
              <Button variant="ghost" loading={busy === "reopen"} disabled={pending} onClick={() => run("reopen", () => reopenStatement(statement.id))}>
                Terug naar concept
              </Button>
            </div>
          </>
        )}

        {statement.status === "afgekeurd" && (
          <>
            <p className={styles.text}>De opdrachtgever heeft deze staat afgekeurd.</p>
            {statement.approvalNote && <blockquote className={styles.note}>{statement.approvalNote}</blockquote>}
            <div className={styles.btnRow}>
              <Button loading={busy === "reopen"} disabled={pending} onClick={() => run("reopen", () => reopenStatement(statement.id))}>
                Opnieuw openen en aanpassen
              </Button>
            </div>
          </>
        )}

        {statement.status === "goedgekeurd" && (
          <>
            <p className={ui.success}>
              <Check size={14} strokeWidth={1.75} aria-hidden="true" />
              {statement.approvalMethod === "upload" ? "Goedgekeurd via een geüpload, ondertekend document." : "Goedgekeurd door de opdrachtgever via de link."}
            </p>
            <div className={styles.btnRow}>
              {statement.invoiceId ? (
                <ButtonLink href={`/facturen/${statement.invoiceId}`}>
                  <Receipt size={16} strokeWidth={1.75} aria-hidden="true" /> Factuur bekijken
                </ButtonLink>
              ) : (
                <Button
                  loading={busy === "invoice"}
                  disabled={pending}
                  onClick={() =>
                    run("invoice", async () => {
                      const r = await createInvoiceFromStatement(statement.id);
                      if (r.id) router.push(`/facturen/${r.id}`);
                      return r;
                    }, "Factuur gemaakt")
                  }
                >
                  <Receipt size={16} strokeWidth={1.75} aria-hidden="true" /> Factuur maken
                </Button>
              )}
              {statement.approvalMethod === "upload" && statement.approvalFileName && (
                <Button
                  variant="secondary"
                  loading={busy === "doc"}
                  disabled={pending}
                  onClick={() =>
                    run("doc", async () => {
                      const r = await getApprovalDocumentUrl(statement.id);
                      if ("error" in r) return { error: r.error };
                      window.location.assign(r.url);
                    })
                  }
                >
                  <Download size={16} strokeWidth={1.75} aria-hidden="true" /> {statement.approvalFileName}
                </Button>
              )}
            </div>
          </>
        )}

        <div className={styles.btnRow}>
          <ButtonLink href={printHref} variant="ghost" size="sm">
            <Printer size={14} strokeWidth={1.75} aria-hidden="true" /> Afdruk en PDF
          </ButtonLink>
        </div>
        {error && <p role="alert" className={ui.error}>{error}</p>}
      </div>

      <div className={styles.toggleRow}>
        <Button variant="ghost" size="sm" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Minder kolommen tonen" : "Alle kolommen tonen"}
        </Button>
      </div>
      <StatementTable
        showAll={showAll}
        lines={lines}
        texts={editable ? texts : undefined}
        onText={editable ? (id, text) => { setTexts((t) => ({ ...t, [id]: text })); setError(undefined); setSaved(false); } : undefined}
      />

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent title="Vorderingsstaat verwijderen" description="Deze conceptstaat en de ingevulde hoeveelheden verdwijnen. Dit kan niet ongedaan gemaakt worden.">
          <div className={ui.formActions}>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Annuleren</Button>
            <Button
              variant="danger"
              loading={busy === "delete"}
              onClick={() =>
                run("delete", async () => {
                  const r = await deleteStatement(statement.id);
                  if (r.error) { setConfirmDelete(false); return r; }
                  router.push(`/projecten/${statement.projectId}`);
                  return r;
                })
              }
            >
              Verwijderen
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

