"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Dossier documents live in the private storage bucket "dossiers". File bytes never pass through
// a server action: the client uploads straight to storage with a signed upload URL.

const BUCKET = "dossiers";
const MAX_BYTES = 50 * 1024 * 1024;
const KINDS = ["lastenboek", "meetstaat", "plan", "eendraadschema", "leveranciersofferte", "ander"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOO_BIG = "Dit bestand is groter dan 50 MB. Kies een kleiner bestand.";

export type DocResult = { ok?: true; error?: string };
export type UploadUrl = { path: string; token: string } | { error: string };

const isKind = (k: string): k is (typeof KINDS)[number] => (KINDS as readonly string[]).includes(k);

function safeName(name: string) {
  const cleaned = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(-120);
  return cleaned || "bestand";
}

async function authed() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? supabase : null;
}

export async function createUploadUrl(requestId: string, fileName: string, kind: string): Promise<UploadUrl> {
  const supabase = await authed();
  if (!supabase) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(requestId) || typeof fileName !== "string" || !fileName.trim()) return { error: "Uploaden is mislukt." };
  if (!isKind(kind)) return { error: "Kies eerst een soort document." };

  const path = `${requestId}/${crypto.randomUUID()}-${safeName(fileName)}`;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Uploaden is mislukt. Probeer het opnieuw." };
  return { path: data.path, token: data.token };
}

export async function registerDocument(
  requestId: string,
  input: { path: string; fileName: string; kind: string; sizeBytes: number; contentType: string | null },
): Promise<DocResult & { id?: string }> {
  const supabase = await authed();
  if (!supabase) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(requestId) || !isKind(input.kind)) return { error: "Document opslaan is mislukt." };
  if (typeof input.path !== "string" || !input.path.startsWith(`${requestId}/`) || input.path.includes("..")) {
    return { error: "Document opslaan is mislukt." };
  }
  const size = Number(input.sizeBytes);
  if (!Number.isFinite(size) || size < 0) return { error: "Document opslaan is mislukt." };
  if (size > MAX_BYTES) {
    await supabase.storage.from(BUCKET).remove([input.path]);
    return { error: TOO_BIG };
  }

  const { data, error } = await supabase
    .from("request_documents")
    .insert({
      request_id: requestId,
      kind: input.kind,
      file_name: String(input.fileName).slice(0, 255),
      storage_path: input.path,
      size_bytes: size,
      content_type: input.contentType,
    })
    .select("id")
    .single();
  if (error || !data) {
    // Only clean up an object that no row points to.
    const { data: known } = await supabase.from("request_documents").select("id").eq("storage_path", input.path).maybeSingle();
    if (!known) await supabase.storage.from(BUCKET).remove([input.path]);
    return { error: "Document opslaan is mislukt." };
  }

  revalidatePath(`/aanvragen/${requestId}`);
  return { ok: true, id: data.id };
}

export async function getDocumentUrl(documentId: string): Promise<{ url: string } | { error: string }> {
  const supabase = await authed();
  if (!supabase) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(documentId)) return { error: "Downloaden is mislukt." };

  const { data: doc } = await supabase.from("request_documents").select("storage_path, file_name").eq("id", documentId).maybeSingle();
  if (!doc) return { error: "Dit document bestaat niet meer." };
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(doc.storage_path, 60, { download: doc.file_name });
  if (error || !data) return { error: "Downloaden is mislukt." };
  return { url: data.signedUrl };
}

export async function deleteDocument(documentId: string): Promise<DocResult> {
  const supabase = await authed();
  if (!supabase) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(documentId)) return { error: "Verwijderen is mislukt." };

  const { data: doc } = await supabase.from("request_documents").select("request_id, storage_path").eq("id", documentId).maybeSingle();
  if (!doc) return { ok: true };
  const { error } = await supabase.from("request_documents").delete().eq("id", documentId);
  if (error) return { error: "Verwijderen is mislukt." };
  await supabase.storage.from(BUCKET).remove([doc.storage_path]);

  revalidatePath(`/aanvragen/${doc.request_id}`);
  return { ok: true };
}
