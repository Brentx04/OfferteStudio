"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isMissingWorkTypes, parseWorkTypes } from "@/lib/work-types";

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

  const row = { client_id: clientId, title, notes: s("notes") || null, position: Date.now() };
  let { error } = await supabase.from("requests").insert({ ...row, work_types: parseWorkTypes(formData.getAll("work_types").map(String)) });
  // Before migration 20261209120000 the column is missing: save the request without it.
  if (isMissingWorkTypes(error)) ({ error } = await supabase.from("requests").insert(row));
  if (error) return { error: "De aanvraag kon niet worden opgeslagen." };

  revalidatePath("/aanvragen");
  return { ok: true };
}

export async function updateWorkTypes(requestId: string, types: string[]): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) return { error: "Soort werk opslaan is mislukt." };

  const { error } = await supabase.from("requests").update({ work_types: parseWorkTypes(Array.isArray(types) ? types.map(String) : []) }).eq("id", requestId);
  if (isMissingWorkTypes(error)) return { error: "Soort werk werkt pas na de databasemigratie van 9 december." };
  if (error) return { error: "Soort werk opslaan is mislukt." };

  revalidatePath("/aanvragen");
  revalidatePath("/pipeline");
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
    .select("default_vat_rate, quote_validity_days, margin_materiaal, margin_arbeid, margin_onderaanneming, margin_materieel")
    .maybeSingle();

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + (settings?.quote_validity_days ?? 30));

  const { data: quote, error } = await supabase
    .from("quotes")
    .insert({
      request_id: requestId,
      vat_rate: settings?.default_vat_rate ?? 21,
      valid_until: validUntil.toISOString().slice(0, 10),
      created_by: user.id,
      margin_materiaal: settings?.margin_materiaal ?? null,
      margin_arbeid: settings?.margin_arbeid ?? null,
      margin_onderaanneming: settings?.margin_onderaanneming ?? null,
      margin_materieel: settings?.margin_materieel ?? null,
    })
    .select("id")
    .single();
  if (error || !quote) throw new Error("Offerte aanmaken is mislukt.");

  const { error: statusError } = await supabase.from("requests").update({ status: "offerte_op_te_maken" }).eq("id", requestId);
  if (statusError) throw new Error("Offerte aanmaken is mislukt.");

  revalidatePath("/aanvragen");
  redirect(`/offertes/${quote.id}`);
}
