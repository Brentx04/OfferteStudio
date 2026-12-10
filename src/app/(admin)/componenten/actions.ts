"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES, type Category } from "@/lib/pricing";
import { saveComponent, type AtomInput, type GroupValue } from "./[id]/actions";

export type ActionResult = { ok?: true; error?: string };
export type CreateResult = { ok?: true; error?: string; id?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v: string | undefined, fallback: number) => Number((v ?? "").trim().replace(",", ".") || fallback);

// Creates the component row, then its atoms through saveComponent (one validation path for create and
// update). When the atoms fail, the new component is removed again so no empty shell stays behind.
export async function createComponent(formData: FormData): Promise<CreateResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Geef het component een naam." };
  const description = String(formData.get("description") ?? "").trim() || null;
  const category = String(formData.get("category") ?? "").trim() || null;
  const rawGroup = String(formData.get("group") ?? "");
  const group: GroupValue | null = rawGroup === "appartementen" || rawGroup === "industrie" ? rawGroup : null;

  const field = (key: string) => formData.getAll(key).map(String);
  const [names, skus, categories, qtys, units, prices] = ["atom_name", "atom_sku", "atom_category", "atom_qty", "atom_unit", "atom_price"].map(field);
  const atoms: AtomInput[] = names
    .map((n, i) => ({
      category: (CATEGORIES as readonly string[]).includes(categories[i]) ? (categories[i] as Category) : "materiaal",
      name: n.trim(),
      sku: skus[i]?.trim() || null,
      quantity: num(qtys[i], 1),
      unit: units[i]?.trim() || "st",
      unitPrice: num(prices[i], 0),
      manufacturer: null,
      supplierArticleId: null,
    }))
    .filter((a) => a.name);
  if (atoms.length === 0) return { error: "Een component heeft minstens één atoom nodig." };

  const { data: created, error } = await supabase.from("components").insert({ name, description, category, catalog_group: group }).select("id").single();
  if (error || !created) return { error: "Opslaan is mislukt. Probeer het opnieuw." };

  const res = await saveComponent(created.id, { name, description, category, group, atoms, children: [] });
  if (res.error) {
    await supabase.from("components").delete().eq("id", created.id);
    return { error: res.error };
  }
  revalidatePath("/componenten");
  return { ok: true, id: created.id };
}

// Atoms are removed with their component (on delete cascade). A component that is still a
// subcomponent of another one is protected by the database (on delete restrict).
export async function deleteComponent(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(id)) return { error: "Component niet gevonden." };
  const { error } = await supabase.from("components").delete().eq("id", id);
  if (error) {
    return {
      error: error.code === "23503"
        ? "Dit component wordt nog gebruikt als subcomponent van een ander component. Verwijder het daar eerst."
        : "Verwijderen is mislukt.",
    };
  }
  revalidatePath("/componenten");
  return { ok: true };
}
