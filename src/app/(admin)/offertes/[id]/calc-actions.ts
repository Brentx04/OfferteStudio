"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { recalcQuote } from "@/lib/calc/server";
import { CATEGORIES } from "@/lib/pricing";

export type CalcResult = { ok?: true; error?: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_DRAFT = "Deze offerte kan niet meer aangepast worden.";
const NOT_AUTH = "Je bent niet ingelogd.";

// Auth check, then the draft guard. Returns the request id of the quote (needed for dossier files).
async function guard(supabase: Supabase, quoteId: string): Promise<{ error: string } | { requestId: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NOT_AUTH };
  if (!UUID.test(quoteId)) return { error: "Ongeldige offerte." };
  const { data } = await supabase.from("quotes").select("id, status, request_id").eq("id", quoteId).maybeSingle();
  if (data?.status !== "draft") return { error: NOT_DRAFT };
  return { requestId: data.request_id as string };
}

export type LinePricingInput =
  | { mode: "open" }
  | { mode: "component"; componentId: string }
  | { mode: "artikel"; supplierArticleId: string }
  | { mode: "vrij"; unitPrice: number }
  | {
      mode: "extern";
      supplier: string;
      status: "te_vragen" | "gevraagd" | "ontvangen";
      amount: number | null;
      documentId: string | null;
    };

const RESET = {
  component_id: null,
  supplier_article_id: null,
  unit_price: null,
  sourcing: "intern",
  external_supplier: null,
  price_request_status: null,
  external_amount: null,
  external_document_id: null,
  cost_materiaal: 0,
  cost_arbeid: 0,
  cost_onderaanneming: 0,
  cost_materieel: 0,
  labor_hours: 0,
} as const;

async function applyPricing(supabase: Supabase, requestId: string, input: LinePricingInput): Promise<{ error: string } | { patch: Record<string, unknown> }> {
  switch (input.mode) {
    case "open":
      return { patch: { ...RESET, line_type: "open" } };
    case "component": {
      if (!UUID.test(input.componentId)) return { error: "Ongeldig component." };
      const { data } = await supabase.from("components").select("id").eq("id", input.componentId).maybeSingle();
      if (!data) return { error: "Component niet gevonden." };
      return { patch: { ...RESET, line_type: "component", component_id: input.componentId } };
    }
    case "artikel": {
      if (!UUID.test(input.supplierArticleId)) return { error: "Ongeldig artikel." };
      const { data } = await supabase.from("supplier_articles").select("id").eq("id", input.supplierArticleId).maybeSingle();
      if (!data) return { error: "Artikel niet gevonden." };
      return { patch: { ...RESET, line_type: "leveranciersartikel", supplier_article_id: input.supplierArticleId } };
    }
    case "vrij": {
      if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) return { error: "Geef een prijs van 0 of meer in." };
      return { patch: { ...RESET, line_type: "vrije_prijs", unit_price: Math.round(input.unitPrice * 100) / 100 } };
    }
    case "extern": {
      const supplier = input.supplier.trim().slice(0, 200);
      if (!supplier) return { error: "Geef de naam van de onderaannemer of leverancier in." };
      if (!["te_vragen", "gevraagd", "ontvangen"].includes(input.status)) return { error: "Ongeldige status." };
      const received = input.status === "ontvangen";
      if (received && (input.amount == null || !Number.isFinite(input.amount) || input.amount < 0)) {
        return { error: "Geef het ontvangen bedrag in." };
      }
      let documentId: string | null = null;
      if (input.documentId) {
        if (!UUID.test(input.documentId)) return { error: "Ongeldig document." };
        const { data } = await supabase.from("request_documents").select("id").eq("id", input.documentId).eq("request_id", requestId).maybeSingle();
        if (!data) return { error: "Document niet gevonden." };
        documentId = data.id as string;
      }
      const amount = received ? Math.round((input.amount as number) * 100) / 100 : null;
      return {
        patch: {
          ...RESET,
          // A received amount makes the line priced (recalc fills unit_price); before that it stays open.
          line_type: amount == null ? "open" : "vrije_prijs",
          sourcing: "extern",
          external_supplier: supplier,
          price_request_status: input.status,
          external_amount: amount,
          external_document_id: documentId,
        },
      };
    }
  }
}

async function finish(supabase: Supabase, quoteId: string): Promise<CalcResult> {
  await recalcQuote(supabase, quoteId);
  revalidatePath(`/offertes/${quoteId}`);
  return { ok: true };
}

export async function setLinePricing(quoteId: string, lineId: string, input: LinePricingInput): Promise<CalcResult> {
  const supabase = await createClient();
  const g = await guard(supabase, quoteId);
  if ("error" in g) return g;
  if (!UUID.test(lineId)) return { error: "Ongeldige regel." };

  const res = await applyPricing(supabase, g.requestId, input);
  if ("error" in res) return res;
  const { data, error } = await supabase
    .from("quote_lines")
    .update(res.patch)
    .eq("id", lineId)
    .eq("quote_id", quoteId)
    .not("line_type", "in", "(titel,tekst)")
    .select("id");
  if (error || !data?.length) return { error: "Opslaan is mislukt." };
  return finish(supabase, quoteId);
}

/** Assigns one component to several open lines at once. */
export async function bulkAssignComponent(quoteId: string, lineIds: string[], componentId: string): Promise<CalcResult> {
  const supabase = await createClient();
  const g = await guard(supabase, quoteId);
  if ("error" in g) return g;
  if (lineIds.length === 0 || lineIds.length > 500 || !lineIds.every((id) => UUID.test(id))) return { error: "Kies minstens één regel." };
  const res = await applyPricing(supabase, g.requestId, { mode: "component", componentId });
  if ("error" in res) return res;
  const { error } = await supabase
    .from("quote_lines")
    .update(res.patch)
    .in("id", lineIds)
    .eq("quote_id", quoteId)
    .not("line_type", "in", "(titel,tekst)");
  if (error) return { error: "Opslaan is mislukt." };
  return finish(supabase, quoteId);
}

export type MarginsInput = Record<(typeof CATEGORIES)[number], number>;

/** Saves the margins of this quote (percentages) and recalculates every priced line. */
export async function saveMargins(quoteId: string, margins: MarginsInput): Promise<CalcResult> {
  const supabase = await createClient();
  const g = await guard(supabase, quoteId);
  if ("error" in g) return g;
  const patch: Record<string, number> = {};
  for (const k of CATEGORIES) {
    const v = Number(margins[k]);
    if (!Number.isFinite(v) || v < 0 || v > 999) return { error: "Een marge ligt tussen 0 en 999 procent." };
    patch[`margin_${k}`] = Math.round(v * 100) / 100;
  }
  const { error } = await supabase.from("quotes").update(patch).eq("id", quoteId);
  if (error) return { error: "Opslaan is mislukt." };
  return finish(supabase, quoteId);
}

export type ArticleHit = { id: string; number: string; description: string; unit: string; price: number; priceDate: string; supplier: string | null };

/** Searches supplier articles by article number or description. */
export async function searchSupplierArticles(query: string): Promise<ArticleHit[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const q = query.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (q.length < 2) return [];
  const { data } = await supabase
    .from("supplier_articles")
    .select("id, article_number, description, unit, price, price_date, suppliers(name)")
    .or(`article_number.ilike.%${q}%,description.ilike.%${q}%`)
    .order("article_number")
    .limit(20);
  return ((data ?? []) as unknown as { id: string; article_number: string; description: string; unit: string; price: number; price_date: string; suppliers: { name: string } | { name: string }[] | null }[]).map((a) => ({
    id: a.id,
    number: a.article_number,
    description: a.description,
    unit: a.unit,
    price: Number(a.price),
    priceDate: a.price_date,
    supplier: (Array.isArray(a.suppliers) ? a.suppliers[0] : a.suppliers)?.name ?? null,
  }));
}

/** Step 1 of a supplier quote upload: a signed upload URL in the dossier bucket. */
export async function createSupplierQuoteUpload(quoteId: string, fileName: string): Promise<{ error: string } | { path: string; token: string }> {
  const supabase = await createClient();
  const g = await guard(supabase, quoteId);
  if ("error" in g) return g;
  const safe = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "offerte.pdf";
  const path = `${g.requestId}/${randomUUID()}-${safe}`;
  const { data, error } = await supabase.storage.from("dossiers").createSignedUploadUrl(path);
  if (error || !data) return { error: "Uploaden is mislukt." };
  return { path, token: data.token };
}

/** Step 2: registers the uploaded file in the dossier (kind leveranciersofferte). */
export async function registerSupplierQuote(
  quoteId: string,
  file: { path: string; name: string; size: number; type: string },
): Promise<{ error: string } | { id: string }> {
  const supabase = await createClient();
  const g = await guard(supabase, quoteId);
  if ("error" in g) return g;
  if (!file.path.startsWith(`${g.requestId}/`) || file.path.includes("..")) return { error: "Ongeldig bestand." };
  const { data: existing } = await supabase.from("request_documents").select("id").eq("storage_path", file.path).maybeSingle();
  const { data, error } = await supabase
    .from("request_documents")
    .insert({
      request_id: g.requestId,
      kind: "leveranciersofferte",
      file_name: file.name.slice(0, 200),
      storage_path: file.path,
      size_bytes: Number.isFinite(file.size) ? file.size : null,
      content_type: file.type || null,
    })
    .select("id")
    .single();
  if (error || !data) {
    // Only clean up an object that no document row points to.
    if (!existing) await supabase.storage.from("dossiers").remove([file.path]);
    return { error: "Het bestand kon niet opgeslagen worden." };
  }
  return { id: data.id as string };
}
