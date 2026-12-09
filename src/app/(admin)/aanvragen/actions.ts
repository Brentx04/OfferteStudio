"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok?: true; error?: string };

export async function createRequest(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const s = (k: string) => String(formData.get(k) ?? "").trim();
  const name = s("client_name");
  const email = s("client_email").toLowerCase();
  const title = s("title");
  if (!name || !email) return { error: "Naam en e-mailadres van de klant zijn verplicht." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Dat e-mailadres lijkt niet te kloppen." };
  if (!title) return { error: "Geef de aanvraag een titel." };

  // Reuse an existing client with the same e-mail address.
  const escaped = email.replace(/[\\%_]/g, "\\$&");
  const { data: existing } = await supabase.from("clients").select("id").ilike("email", escaped).limit(1).maybeSingle();
  let clientId = existing?.id as string | undefined;
  if (!clientId) {
    const { data: created, error } = await supabase
      .from("clients")
      .insert({
        name,
        email,
        phone: s("client_phone") || null,
        address: s("client_address") || null,
        vat_number: s("client_vat") || null,
      })
      .select("id")
      .single();
    if (error || !created) return { error: "De klant kon niet worden opgeslagen." };
    clientId = created.id;
  }

  const { error } = await supabase.from("requests").insert({
    client_id: clientId,
    title,
    notes: s("notes") || null,
    position: Date.now(),
  });
  if (error) return { error: "De aanvraag kon niet worden opgeslagen." };

  revalidatePath("/aanvragen");
  return { ok: true };
}

// Creates an empty draft quote for a request and moves the card to "Offerte op te maken".
export async function createQuote(requestId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Je bent niet ingelogd.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw new Error("Offerte aanmaken is mislukt.");

  const { data: settings } = await supabase
    .from("company_settings")
    .select("default_vat_rate, quote_validity_days")
    .maybeSingle();

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + (settings?.quote_validity_days ?? 30));

  const { data: quote, error } = await supabase
    .from("quotes")
    .insert({
      request_id: requestId,
      vat_rate: settings?.default_vat_rate ?? 21,
      valid_until: validUntil.toISOString().slice(0, 10),
    })
    .select("id")
    .single();
  if (error || !quote) throw new Error("Offerte aanmaken is mislukt.");

  const { error: statusError } = await supabase.from("requests").update({ status: "offerte_op_te_maken" }).eq("id", requestId);
  if (statusError) throw new Error("Offerte aanmaken is mislukt.");

  revalidatePath("/aanvragen");
  redirect(`/offertes/${quote.id}`);
}
