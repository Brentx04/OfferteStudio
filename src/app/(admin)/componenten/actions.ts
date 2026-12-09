"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok?: true; error?: string };

type ParsedComponent = {
  name: string;
  description: string | null;
  category: string | null;
  atoms: { name: string; sku: string | null; unit_price: number; quantity: number }[];
};

// Shared form parsing and validation for create and update.
function parseComponentForm(formData: FormData): { error: string } | { value: ParsedComponent } {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const category = String(formData.get("category") ?? "").trim() || null;
  if (!name) return { error: "Geef het component een naam." };
  if (name.length > 120) return { error: "De naam mag maximaal 120 tekens lang zijn." };
  if (description && description.length > 500) return { error: "De beschrijving mag maximaal 500 tekens lang zijn." };
  if (category && category.length > 60) return { error: "De categorie mag maximaal 60 tekens lang zijn." };

  const names = formData.getAll("atom_name").map(String);
  const skus = formData.getAll("atom_sku").map(String);
  const prices = formData.getAll("atom_price").map(String);
  const qtys = formData.getAll("atom_qty").map(String);

  const atoms = names
    .map((n, i) => ({
      name: n.trim(),
      sku: skus[i]?.trim() || null,
      unit_price: Number(prices[i]?.replace(",", ".") || 0),
      quantity: Number(qtys[i]?.replace(",", ".") || 1),
    }))
    .filter((a) => a.name);

  if (atoms.length === 0) return { error: "Een component heeft minstens één atoom nodig." };
  if (atoms.some((a) => a.name.length > 120 || (a.sku?.length ?? 0) > 60))
    return { error: "Een atoom heeft een te lange naam of SKU." };
  if (atoms.some((a) => !Number.isFinite(a.unit_price) || a.unit_price < 0))
    return { error: "Een prijs moet een getal van 0 of meer zijn." };
  if (atoms.some((a) => !Number.isFinite(a.quantity) || a.quantity <= 0))
    return { error: "Een aantal moet groter zijn dan 0." };

  return { value: { name, description, category, atoms } };
}

// Creates a component and its atoms in one database transaction (create_component RPC).
export async function createComponent(formData: FormData): Promise<ActionResult> {
  const parsed = parseComponentForm(formData);
  if ("error" in parsed) return { error: parsed.error };
  const { name, description, category, atoms } = parsed.value;

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_component", {
    p_name: name,
    p_description: description,
    p_category: category,
    p_atoms: atoms,
  });
  if (error) return { error: "Opslaan is mislukt. Probeer het opnieuw." };

  revalidatePath("/componenten");
  return { ok: true };
}

// Replaces a component's atoms. New atoms are inserted before the old ones are
// deleted, so a failure never leaves the component without atoms. Quote lines hold
// snapshots, so sent quotes keep their prices.
export async function updateComponent(id: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const parsed = parseComponentForm(formData);
  if ("error" in parsed) return { error: parsed.error };
  const { name, description, category, atoms } = parsed.value;

  const [{ data: old, error: readError }, { data: updated, error: updateError }] = await Promise.all([
    supabase.from("atoms").select("id").eq("component_id", id),
    supabase.from("components").update({ name, description, category }).eq("id", id).select("id").maybeSingle(),
  ]);
  if (readError || updateError) return { error: "Opslaan is mislukt." };
  if (!updated) return { error: "Component niet gevonden." };
  const oldIds = (old ?? []).map((a) => a.id);

  const { data: inserted, error: insertError } = await supabase
    .from("atoms")
    .insert(atoms.map((a, position) => ({ ...a, component_id: id, position })))
    .select("id");
  if (insertError) return { error: "Opslaan is mislukt." };

  if (oldIds.length > 0) {
    const { error: deleteError } = await supabase.from("atoms").delete().in("id", oldIds);
    if (deleteError) {
      // Best-effort rollback of the new atoms so the component keeps its old set.
      const newIds = (inserted ?? []).map((a) => a.id);
      if (newIds.length > 0) await supabase.from("atoms").delete().in("id", newIds);
      return { error: "Opslaan is mislukt. Probeer het opnieuw." };
    }
  }

  revalidatePath("/componenten");
  return { ok: true };
}

// Atoms are removed with their component (on delete cascade).
export async function deleteComponent(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("components").delete().eq("id", id);
  if (error) return { error: "Verwijderen is mislukt." };
  revalidatePath("/componenten");
  return { ok: true };
}
