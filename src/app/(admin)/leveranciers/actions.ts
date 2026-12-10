"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { recalcAffectedDrafts } from "@/lib/calc/server";
import { getAdapter } from "@/lib/suppliers";
import type { SupplierArticleInput } from "@/lib/suppliers/types";

export type ActionResult = { ok?: true; error?: string };
export type ChunkResult = ActionResult & { created?: number; updated?: number; unchanged?: number; changedIds?: string[] };
export type RecalcResult = ActionResult & { quotes?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CHUNK = 500;
const MAX_IDS = 10000;
const today = () => new Date().toISOString().slice(0, 10);
const NOT_LOGGED_IN = "Je bent niet ingelogd.";

async function authed() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? supabase : null;
}

function validArticle(a: SupplierArticleInput): boolean {
  return (
    typeof a?.article_number === "string" && a.article_number.trim().length > 0 && a.article_number.length <= 60 &&
    typeof a.description === "string" && a.description.length <= 300 &&
    (a.manufacturer == null || (typeof a.manufacturer === "string" && a.manufacturer.length <= 120)) &&
    typeof a.unit === "string" && a.unit.length > 0 && a.unit.length <= 20 &&
    typeof a.price === "number" && Number.isFinite(a.price) && a.price >= 0 && a.price < 1e8 &&
    typeof a.price_date === "string" && ISO_DATE.test(a.price_date)
  );
}

/**
 * Upserts one chunk (max 500) of a parsed price list on (supplier_id, article_number).
 * Returns the ids of articles whose price changed, so the caller can recalculate once at the end.
 */
export async function importArticleChunk(supplierId: string, articles: SupplierArticleInput[]): Promise<ChunkResult> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(supplierId)) return { error: "Onbekende leverancier." };
  if (!Array.isArray(articles) || articles.length === 0 || articles.length > MAX_CHUNK) return { error: "Ongeldige importgegevens." };
  if (!articles.every(validArticle)) return { error: "De lijst bevat ongeldige rijen. Lees het bestand opnieuw in." };

  // PostgREST quotes in() values with double quotes, so a number containing one cannot be looked up safely: skip it.
  const rows = new Map(articles.map((a) => [a.article_number.trim(), a] as const).filter(([n]) => !n.includes('"')));
  const keys = [...rows.keys()];
  const existing: { id: string; article_number: string; description: string; manufacturer: string | null; unit: string; price: number; price_date: string }[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const { data, error: readError } = await supabase
      .from("supplier_articles")
      .select("id, article_number, description, manufacturer, unit, price, price_date")
      .eq("supplier_id", supplierId)
      .in("article_number", keys.slice(i, i + 100))
      .overrideTypes<typeof existing>();
    if (readError) return { error: "Importeren is mislukt. Probeer het opnieuw." };
    existing.push(...(data ?? []));
  }
  const byNumber = new Map(existing.map((e) => [e.article_number, e]));

  const changedIds: string[] = [];
  let created = 0, updated = 0, unchanged = 0;
  const write: Record<string, unknown>[] = [];
  for (const [number, a] of rows) {
    const old = byNumber.get(number);
    const manufacturer = a.manufacturer?.trim() || null;
    if (old) {
      const same = Number(old.price) === a.price && old.price_date === a.price_date && old.description === a.description &&
        (old.manufacturer ?? null) === manufacturer && old.unit === a.unit;
      if (same) { unchanged++; continue; }
      updated++;
      if (Number(old.price) !== a.price) changedIds.push(old.id as string);
    } else created++;
    write.push({
      supplier_id: supplierId, article_number: number, description: a.description || number, manufacturer,
      unit: a.unit, price: a.price, price_date: a.price_date, source: "import", updated_at: new Date().toISOString(),
    });
  }
  if (write.length) {
    const { error } = await supabase.from("supplier_articles").upsert(write, { onConflict: "supplier_id,article_number" });
    if (error) return { error: "Importeren is mislukt. Probeer het opnieuw." };
  }
  revalidatePath("/leveranciers");
  return { ok: true, created, updated, unchanged, changedIds };
}

/** Recalculates the draft quotes that use any of the given supplier articles. Sent quotes keep their prices. */
export async function recalcForArticles(articleIds: string[]): Promise<RecalcResult> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!Array.isArray(articleIds) || articleIds.length > MAX_IDS || !articleIds.every((i) => typeof i === "string" && UUID.test(i))) {
    return { error: "Ongeldige artikels." };
  }
  if (articleIds.length === 0) return { ok: true, quotes: 0 };
  try {
    const { quotes } = await recalcAffectedDrafts(supabase, { supplierArticleIds: articleIds });
    revalidatePath("/offertes");
    return { ok: true, quotes };
  } catch {
    return { error: "De prijzen zijn opgeslagen, maar het herberekenen van de offertes is mislukt." };
  }
}

/** Inline price edit: stores the price with today as price date, then recalculates drafts that use the article. */
export async function updateArticlePrice(articleId: string, price: number): Promise<RecalcResult> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(articleId)) return { error: "Onbekend artikel." };
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price >= 1e8) return { error: "Een prijs moet een getal van 0 of meer zijn." };
  const rounded = Math.round(price * 10000) / 10000;

  const { data: old } = await supabase.from("supplier_articles").select("price").eq("id", articleId).maybeSingle();
  if (!old) return { error: "Artikel niet gevonden." };
  const { error } = await supabase.from("supplier_articles").update({ price: rounded, price_date: today(), updated_at: new Date().toISOString() }).eq("id", articleId);
  if (error) return { error: "Opslaan is mislukt." };
  revalidatePath("/leveranciers");
  if (Number(old.price) === rounded) return { ok: true, quotes: 0 };
  return recalcForArticles([articleId]);
}

/** Fetches current prices through the supplier's adapter (Cebeo webservice) for the articles in the catalogue. */
export async function refreshPrices(supplierId: string): Promise<RecalcResult & { updated?: number }> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(supplierId)) return { error: "Onbekende leverancier." };
  const { data: supplier } = await supabase.from("suppliers").select("id, code, name, adapter").eq("id", supplierId).maybeSingle();
  if (!supplier) return { error: "Leverancier niet gevonden." };
  const adapter = getAdapter(supplier);
  if (!adapter.isConfigured()) return { error: "De koppeling is nog niet actief: de sleutel ontbreekt." };

  const { data: articles } = await supabase.from("supplier_articles").select("id, article_number, price").eq("supplier_id", supplierId).limit(5000);
  const list = articles ?? [];
  if (list.length === 0) return { ok: true, updated: 0, quotes: 0 };
  let prices;
  try {
    prices = await adapter.fetchPrices(list.map((a) => a.article_number as string));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Prijzen vernieuwen is mislukt." };
  }
  const byNumber = new Map(list.map((a) => [a.article_number as string, a]));
  const changed: string[] = [];
  for (const p of prices) {
    const a = byNumber.get(p.article_number);
    if (!a || Number(a.price) === p.price) continue;
    const { error } = await supabase.from("supplier_articles")
      .update({ price: p.price, price_date: p.price_date, source: "cebeo", updated_at: new Date().toISOString() }).eq("id", a.id);
    if (!error) changed.push(a.id as string);
  }
  revalidatePath("/leveranciers");
  const res = await recalcForArticles(changed);
  return res.error ? res : { ...res, updated: changed.length };
}
