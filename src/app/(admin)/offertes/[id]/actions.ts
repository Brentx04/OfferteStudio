"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok?: true; error?: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Quotes can only be edited while they are drafts.
async function draftQuoteId(supabase: Supabase, quoteId: string) {
  const { data } = await supabase.from("quotes").select("id, status").eq("id", quoteId).maybeSingle();
  return data?.status === "draft" ? data.id : null;
}

export async function addQuoteLine(quoteId: string, componentId: string): Promise<ActionResult> {
  const supabase = await createClient();
  if (!(await draftQuoteId(supabase, quoteId))) return { error: "Deze offerte kan niet meer aangepast worden." };

  const { data: comp } = await supabase
    .from("components")
    .select("id, name, description, atoms(name, sku, unit_price, quantity, position)")
    .eq("id", componentId)
    .maybeSingle();
  if (!comp) return { error: "Component niet gevonden." };

  const atoms = [...comp.atoms].sort((a, b) => a.position - b.position);
  // Snapshot: later price changes in the inventory never alter this quote.
  const unitPrice = Math.round(atoms.reduce((s, a) => s + Number(a.unit_price) * Number(a.quantity), 0) * 100) / 100;

  const { count } = await supabase.from("quote_lines").select("id", { count: "exact", head: true }).eq("quote_id", quoteId);

  const { error } = await supabase.from("quote_lines").insert({
    quote_id: quoteId,
    component_id: comp.id,
    name: comp.name,
    description: comp.description,
    quantity: 1,
    unit_price: unitPrice,
    atoms_snapshot: atoms.map(({ name, sku, unit_price, quantity }) => ({ name, sku, unit_price, quantity })),
    position: count ?? 0,
  });
  if (error) return { error: "De regel kon niet toegevoegd worden." };

  revalidatePath(`/offertes/${quoteId}`);
  return { ok: true };
}

export async function updateLineQuantity(quoteId: string, lineId: string, quantity: number): Promise<ActionResult> {
  if (!Number.isFinite(quantity) || quantity <= 0) return { error: "Aantal moet groter zijn dan 0." };
  const supabase = await createClient();
  if (!(await draftQuoteId(supabase, quoteId))) return { error: "Deze offerte kan niet meer aangepast worden." };
  const { error } = await supabase.from("quote_lines").update({ quantity }).eq("id", lineId).eq("quote_id", quoteId);
  if (error) return { error: "Opslaan is mislukt." };
  revalidatePath(`/offertes/${quoteId}`);
  return { ok: true };
}

export async function removeLine(quoteId: string, lineId: string): Promise<ActionResult> {
  const supabase = await createClient();
  if (!(await draftQuoteId(supabase, quoteId))) return { error: "Deze offerte kan niet meer aangepast worden." };
  const { error } = await supabase.from("quote_lines").delete().eq("id", lineId).eq("quote_id", quoteId);
  if (error) return { error: "Verwijderen is mislukt." };
  revalidatePath(`/offertes/${quoteId}`);
  return { ok: true };
}

export async function updateQuoteSettings(quoteId: string, formData: FormData): Promise<ActionResult> {
  const vat = Number(String(formData.get("vat_rate") ?? "").replace(",", "."));
  if (!Number.isFinite(vat) || vat < 0 || vat > 100) return { error: "BTW-percentage moet tussen 0 en 100 liggen." };
  const validUntil = String(formData.get("valid_until") ?? "") || null;
  const intro = String(formData.get("intro_text") ?? "").trim() || null;
  const terms = String(formData.get("terms_text") ?? "").trim() || null;
  const title = String(formData.get("title") ?? "").trim();
  const footer = String(formData.get("footer") ?? "").trim();

  const supabase = await createClient();
  if (!(await draftQuoteId(supabase, quoteId))) return { error: "Deze offerte kan niet meer aangepast worden." };
  const { error } = await supabase
    .from("quotes")
    .update({
      vat_rate: vat,
      valid_until: validUntil,
      intro_text: intro,
      terms_text: terms,
      document: { ...(title && { title }), ...(footer && { footer }) },
    })
    .eq("id", quoteId);
  if (error) return { error: "Opslaan is mislukt." };
  revalidatePath(`/offertes/${quoteId}`);
  return { ok: true };
}
