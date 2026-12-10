"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { recalcAffectedDrafts } from "@/lib/calc/server";
import { CATEGORIES, round2, type Category } from "@/lib/pricing";

export type AtomInput = {
  category: Category;
  name: string;
  sku: string | null;
  quantity: number; // for labour: hours
  unit: string;
  unitPrice: number; // own cost price, 0 when a supplier article is linked (or labour at the hourly rate)
  manufacturer: string | null;
  supplierArticleId: string | null;
};
export type ChildInput = { childId: string; quantity: number };
export type GroupValue = "appartementen" | "industrie";
export type SaveInput = {
  name: string;
  description: string | null;
  category: string | null;
  group: GroupValue | null;
  atoms: AtomInput[];
  children: ChildInput[];
};
/** `recalculated` is the number of draft quotes that were recalculated. */
export type SaveResult = { ok?: true; error?: string; recalculated?: number };

export type ArticleHit = {
  id: string;
  supplierId: string;
  supplierName: string;
  articleNumber: string;
  description: string;
  manufacturer: string | null;
  unit: string;
  price: number;
  priceDate: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEPTH_MESSAGE = "maximaal twee niveaus";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// The input comes from the browser, so every field is checked again here.
function validate(input: SaveInput): string | null {
  if (!input || typeof input !== "object") return "Ongeldige invoer.";
  const name = text(input.name, 500);
  if (!name) return "Geef het component een naam.";
  if (name.length > 120) return "De naam mag maximaal 120 tekens lang zijn.";
  if ((input.description?.length ?? 0) > 500) return "De beschrijving mag maximaal 500 tekens lang zijn.";
  if ((input.category?.length ?? 0) > 60) return "De categorie mag maximaal 60 tekens lang zijn.";
  if (input.group != null && input.group !== "appartementen" && input.group !== "industrie") return "Kies een geldige groep.";
  if (!Array.isArray(input.atoms) || !Array.isArray(input.children)) return "Ongeldige invoer.";
  if (input.atoms.length === 0 && input.children.length === 0) return "Een component heeft minstens één atoom of subcomponent nodig.";

  for (const a of input.atoms) {
    if (!(CATEGORIES as readonly string[]).includes(a.category)) return "Kies een geldige categorie voor elk atoom.";
    if (!text(a.name, 500)) return "Geef elk atoom een omschrijving.";
    if (a.name.length > 120 || (a.sku?.length ?? 0) > 60 || (a.manufacturer?.length ?? 0) > 80 || a.unit.length > 12)
      return "Een atoom heeft een te lange omschrijving, artikelnummer, fabrikant of eenheid.";
    if (!a.unit.trim()) return "Geef elk atoom een eenheid.";
    if (!Number.isFinite(a.quantity) || a.quantity <= 0) return "Een hoeveelheid moet groter zijn dan 0.";
    if (!Number.isFinite(a.unitPrice) || a.unitPrice < 0) return "Een prijs moet een getal van 0 of meer zijn.";
    if (a.supplierArticleId != null && !UUID.test(a.supplierArticleId)) return "Ongeldig leveranciersartikel.";
  }
  const seen = new Set<string>();
  for (const c of input.children) {
    if (!UUID.test(c.childId)) return "Ongeldig subcomponent.";
    if (seen.has(c.childId)) return "Een subcomponent kan maar één keer voorkomen.";
    seen.add(c.childId);
    if (!Number.isFinite(c.quantity) || c.quantity <= 0) return "Een aantal subcomponenten moet groter zijn dan 0.";
  }
  return null;
}

/**
 * Saves a component: its fields, subcomponents and atoms. New rows are written before old ones are
 * removed, so a failure never leaves the component without atoms. Afterwards the draft quotes that use
 * the component (directly or through a parent) are recalculated; sent quotes keep their prices.
 */
export async function saveComponent(id: string, input: SaveInput): Promise<SaveResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(id)) return { error: "Component niet gevonden." };
  const invalid = validate(input);
  if (invalid) return { error: invalid };

  const name = input.name.trim();
  const childIds = input.children.map((c) => c.childId);

  // Max two levels: check up front so a refusal changes nothing.
  if (childIds.length > 0) {
    if (childIds.includes(id)) return { error: "Een component kan zichzelf niet bevatten." };
    const [{ data: asChild }, { data: grandChildren }] = await Promise.all([
      supabase.from("component_children").select("parent_id").eq("child_id", id).limit(1),
      supabase.from("component_children").select("parent_id").in("parent_id", childIds).limit(1),
    ]);
    if ((asChild ?? []).length > 0)
      return { error: "Dit component is zelf een subcomponent van een ander component en kan daarom geen subcomponenten bevatten (maximaal twee niveaus)." };
    if ((grandChildren ?? []).length > 0) {
      const { data: bad } = await supabase.from("components").select("name").eq("id", (grandChildren as { parent_id: string }[])[0].parent_id).maybeSingle();
      return { error: `${bad?.name ? `“${bad.name}”` : "Een gekozen component"} bevat zelf subcomponenten en kan geen subcomponent worden (maximaal twee niveaus).` };
    }
  }

  // Linked supplier articles: the supplier follows the article.
  const articleIds = [...new Set(input.atoms.map((a) => a.supplierArticleId).filter((x): x is string => !!x))];
  const articles = new Map<string, { supplier_id: string; article_number: string }>();
  if (articleIds.length > 0) {
    const { data, error } = await supabase.from("supplier_articles").select("id, supplier_id, article_number").in("id", articleIds);
    if (error) return { error: "Opslaan is mislukt." };
    for (const a of (data ?? []) as { id: string; supplier_id: string; article_number: string }[]) articles.set(a.id, a);
    if (articles.size !== articleIds.length) return { error: "Een gekozen leveranciersartikel bestaat niet meer. Kies het opnieuw." };
  }

  const [{ data: oldAtoms, error: readAtoms }, { data: oldChildren, error: readChildren }, { data: updated, error: updateError }] = await Promise.all([
    supabase.from("atoms").select("id").eq("component_id", id),
    supabase.from("component_children").select("child_id").eq("parent_id", id),
    supabase
      .from("components")
      .update({ name, description: input.description?.trim() || null, category: input.category?.trim() || null, catalog_group: input.group })
      .eq("id", id)
      .select("id")
      .maybeSingle(),
  ]);
  if (readAtoms || readChildren || updateError) return { error: "Opslaan is mislukt." };
  if (!updated) return { error: "Component niet gevonden." };

  // Subcomponents: insert new first (the database trigger can still refuse), then drop and update the rest.
  const existing = new Set(((oldChildren ?? []) as { child_id: string }[]).map((c) => c.child_id));
  const fresh = input.children.map((c, position) => ({ parent_id: id, child_id: c.childId, quantity: c.quantity, position })).filter((c) => !existing.has(c.child_id));
  if (fresh.length > 0) {
    const { error } = await supabase.from("component_children").insert(fresh);
    if (error) return { error: error.message.includes(DEPTH_MESSAGE) ? error.message : "Opslaan van de subcomponenten is mislukt." };
  }
  const keep = new Set(childIds);
  const removed = [...existing].filter((c) => !keep.has(c));
  if (removed.length > 0) {
    const { error } = await supabase.from("component_children").delete().eq("parent_id", id).in("child_id", removed);
    if (error) return { error: "Opslaan van de subcomponenten is mislukt." };
  }
  const kept = input.children.map((c, position) => ({ c, position })).filter(({ c }) => existing.has(c.childId));
  const keptResults = await Promise.all(
    kept.map(({ c, position }) => supabase.from("component_children").update({ quantity: c.quantity, position }).eq("parent_id", id).eq("child_id", c.childId)),
  );
  if (keptResults.some((r) => r.error)) return { error: "Opslaan van de subcomponenten is mislukt." };

  // Atoms: insert the new set, then delete the old one.
  const oldIds = ((oldAtoms ?? []) as { id: string }[]).map((a) => a.id);
  if (input.atoms.length > 0) {
    const { data: inserted, error: insertError } = await supabase
      .from("atoms")
      .insert(
        input.atoms.map((a, position) => {
          const article = a.supplierArticleId ? articles.get(a.supplierArticleId) : undefined;
          return {
            component_id: id,
            position,
            category: a.category,
            name: a.name.trim(),
            sku: a.sku?.trim() || article?.article_number || null,
            quantity: a.quantity,
            unit: a.unit.trim(),
            unit_price: article ? 0 : round2(a.unitPrice),
            manufacturer: a.manufacturer?.trim() || null,
            supplier_id: article?.supplier_id ?? null,
            supplier_article_id: article ? a.supplierArticleId : null,
          };
        }),
      )
      .select("id");
    if (insertError) return { error: "Opslaan is mislukt." };
    if (oldIds.length > 0) {
      const { error: deleteError } = await supabase.from("atoms").delete().in("id", oldIds);
      if (deleteError) {
        const newIds = (inserted ?? []).map((a: { id: string }) => a.id);
        if (newIds.length > 0) await supabase.from("atoms").delete().in("id", newIds);
        return { error: "Opslaan is mislukt. Probeer het opnieuw." };
      }
    }
  } else if (oldIds.length > 0) {
    const { error: deleteError } = await supabase.from("atoms").delete().in("id", oldIds);
    if (deleteError) return { error: "Opslaan is mislukt. Probeer het opnieuw." };
  }

  let recalculated = 0;
  try {
    recalculated = (await recalcAffectedDrafts(supabase, { componentIds: [id] })).quotes;
  } catch {
    // The component is saved; a failed recalculation must not read as a failed save.
  }

  revalidatePath("/componenten");
  revalidatePath(`/componenten/${id}`);
  if (recalculated > 0) revalidatePath("/offertes", "layout");
  return { ok: true, recalculated };
}

/** Searches supplier articles by article number or description. */
export async function searchSupplierArticles(query: string): Promise<ArticleHit[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  // Strip characters that mean something in a PostgREST filter or an ilike pattern.
  const q = String(query ?? "").replace(/[%_,()"\\*:]/g, " ").trim().slice(0, 60);
  if (q.length < 2) return [];

  const { data } = await supabase
    .from("supplier_articles")
    .select("id, supplier_id, article_number, description, manufacturer, unit, price, price_date, suppliers(name)")
    .or(`article_number.ilike.%${q}%,description.ilike.%${q}%`)
    .order("article_number")
    .limit(20);

  type Row = {
    id: string; supplier_id: string; article_number: string; description: string; manufacturer: string | null;
    unit: string; price: number; price_date: string; suppliers: { name: string } | { name: string }[] | null;
  };
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    supplierId: r.supplier_id,
    supplierName: (Array.isArray(r.suppliers) ? r.suppliers[0]?.name : r.suppliers?.name) ?? "",
    articleNumber: r.article_number,
    description: r.description,
    manufacturer: r.manufacturer,
    unit: r.unit,
    price: Number(r.price),
    priceDate: r.price_date,
  }));
}
