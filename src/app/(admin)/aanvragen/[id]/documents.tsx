"use client";

import { useState, useTransition } from "react";
import { Download, Trash2 } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { FileDropzone, formatFileSize } from "@/components/arc/file-dropzone/file-dropzone";
import { Select } from "@/components/arc/select/select";
import ui from "@/components/ui/ui.module.css";
import { createClient } from "@/lib/supabase/client";
import { createUploadUrl, deleteDocument, getDocumentUrl, registerDocument } from "./document-actions";
import styles from "./detail.module.css";

export type DossierDoc = { id: string; kind: string; file_name: string; size_bytes: number | null; date: string };

export const MAX_DOSSIER_BYTES = 50 * 1024 * 1024;

export const DOC_KINDS: { value: string; label: string }[] = [
  { value: "lastenboek", label: "Lastenboek" },
  { value: "meetstaat", label: "Meetstaat" },
  { value: "plan", label: "Plan" },
  { value: "eendraadschema", label: "Eendraadschema" },
  { value: "leveranciersofferte", label: "Leveranciersofferte" },
  { value: "ander", label: "Ander" },
];
const kindLabel = (k: string) => DOC_KINDS.find((d) => d.value === k)?.label ?? k;

/** Uploads one file to the dossier: signed URL from the server, bytes straight to storage, then a row. */
export async function uploadDossierFile(requestId: string, file: File, kind: string): Promise<{ id?: string; error?: string }> {
  if (file.size > MAX_DOSSIER_BYTES) return { error: "Dit bestand is groter dan 50 MB. Kies een kleiner bestand." };
  const target = await createUploadUrl(requestId, file.name, kind);
  if ("error" in target) return { error: target.error };
  const { error } = await createClient().storage.from("dossiers").uploadToSignedUrl(target.path, target.token, file, {
    contentType: file.type || undefined,
  });
  if (error) return { error: "Uploaden is mislukt. Probeer het opnieuw." };
  const r = await registerDocument(requestId, {
    path: target.path,
    fileName: file.name,
    kind,
    sizeBytes: file.size,
    contentType: file.type || null,
  });
  return r.error ? { error: r.error } : { id: r.id };
}

export const DROPZONE_MESSAGES = {
  tooMany: (max: number) => `Kies maximaal ${max} bestanden tegelijk.`,
  tooLarge: (size: string) => `Het bestand is groter dan ${size}.`,
  failed: "Mislukt: ",
  uploadFailed: "Uploaden is mislukt",
  someRejected: "Niet alle bestanden zijn toegevoegd.",
  uploading: "Bezig met uploaden",
  uploaded: "Toegevoegd",
  retry: "Opnieuw proberen",
  remove: "Verwijderen",
  uploadingAria: (n: string) => `${n} wordt geüpload`,
  retryAria: (n: string) => `${n} opnieuw proberen`,
  removeAria: (n: string) => `${n} verwijderen`,
  added: (count: number) => (count === 1 ? "1 bestand toegevoegd" : `${count} bestanden toegevoegd`),
  listLabel: "Bestanden",
  removed: (n: string) => `${n} verwijderd`,
  uploadedAnnounce: (n: string) => `${n} toegevoegd`,
  failedAnnounce: (n: string, reason: string) => `${n} mislukt. ${reason}`,
  retrying: (n: string) => `${n} wordt opnieuw geprobeerd`,
};

export function Documents({ requestId, docs }: { requestId: string; docs: DossierDoc[] }) {
  const [kind, setKind] = useState("lastenboek");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [, start] = useTransition();

  function download(id: string) {
    setError("");
    setBusy(id);
    start(async () => {
      const r = await getDocumentUrl(id);
      if ("error" in r) setError(r.error);
      else window.location.assign(r.url);
      setBusy(null);
    });
  }

  function remove(id: string) {
    setError("");
    setBusy(id);
    start(async () => {
      const r = await deleteDocument(id);
      if (r.error) setError(r.error);
      setConfirming(null);
      setBusy(null);
    });
  }

  return (
    <div className={styles.docs}>
      {docs.length === 0 ? (
        <div className={ui.group}>
          <p className={ui.emptyText}>Nog geen documenten in dit dossier.</p>
        </div>
      ) : (
        <ul className={`${ui.group} ${styles.docList}`}>
          {docs.map((d) => (
            <li key={d.id} className={styles.docRow}>
              <div className={styles.docMain}>
                <span className={`${ui.rowTitle} ${styles.docName}`} title={d.file_name}>{d.file_name}</span>
                <span className={ui.rowMeta}>
                  {d.size_bytes != null ? `${formatFileSize(d.size_bytes)} · ` : ""}{d.date}
                </span>
              </div>
              <div className={styles.docEnd}>
                <Badge size="sm">{kindLabel(d.kind)}</Badge>
                <Button type="button" variant="ghost" size="sm" loading={busy === d.id && confirming !== d.id} onClick={() => download(d.id)} aria-label={`${d.file_name} downloaden`}>
                  <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>
                {confirming === d.id ? (
                  <>
                    <Button type="button" variant="danger" size="sm" loading={busy === d.id} onClick={() => remove(d.id)}>Zeker weten</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(null)}>Annuleren</Button>
                  </>
                ) : (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(d.id)} aria-label={`${d.file_name} verwijderen`}>
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className={ui.error}>{error}</p>}

      <div className={ui.card}>
        <div className={ui.formStack}>
          <Select label="Soort document" options={DOC_KINDS} value={kind} onValueChange={setKind} />
          <FileDropzone
            label="Bestand toevoegen"
            description="Sleep een bestand hierheen of kies er een op je apparaat."
            note="Maximaal 50 MB per bestand."
            dropLabel="Laat los om toe te voegen"
            maxSize={MAX_DOSSIER_BYTES}
            messages={{ ...DROPZONE_MESSAGES, notAccepted: (n) => `${n} kan niet worden toegevoegd.` }}
            onUpload={async (item, { onProgress }) => {
              if (!item.file) throw new Error("Bestand niet gevonden.");
              onProgress(10);
              const r = await uploadDossierFile(requestId, item.file, kind);
              if (r.error) throw new Error(r.error);
              onProgress(100);
            }}
          />
        </div>
      </div>
    </div>
  );
}
