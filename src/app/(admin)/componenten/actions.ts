"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok?: true; error?: string };

// Creates a component and its atoms in one database transaction (create_component RPC).
export async function createComponent(formData: FormData): Promise<ActionResult> {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const category = String(formData.get("category") ?? "").trim() || null;
  if (!name) return { error: "Geef het component een naam." };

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
  if (atoms.some((a) => !Number.isFinite(a.unit_price) || a.unit_price < 0))
    return { error: "Een prijs moet een getal van 0 of meer zijn." };
  if (atoms.some((a) => !Number.isFinite(a.quantity) || a.quantity <= 0))
    return { error: "Een aantal moet groter zijn dan 0." };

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

// Atoms are removed with their component (on delete cascade).
export async function deleteComponent(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("components").delete().eq("id", id);
  if (error) return { error: "Verwijderen is mislukt." };
  revalidatePath("/componenten");
  return { ok: true };
}
