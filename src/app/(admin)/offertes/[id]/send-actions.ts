"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { appUrl, emailHtml, esc, sendEmail } from "@/lib/email";
import { quoteNumber } from "@/lib/money";

export type SendQuoteResult = { ok?: true; error?: string; link?: string; emailed?: boolean; emailNote?: string };

// Finishes the draft: it becomes read-only, the card moves to "Offerte verstuurd"
// and the client gets an e-mail with a button to the public quote link.
export async function sendQuote(quoteId: string): Promise<SendQuoteResult> {
  const supabase = await createClient();

  const { data: quote } = await supabase
    .from("quotes")
    .select("id, number, status, public_token, created_at, request_id, requests(clients(name, email)), quote_lines(id)")
    .eq("id", quoteId)
    .maybeSingle();
  if (!quote) return { error: "Offerte niet gevonden." };
  if (quote.status !== "draft") return { error: "Deze offerte is al verstuurd." };
  if (quote.quote_lines.length === 0) return { error: "Voeg minstens één regel toe voor je de offerte verstuurt." };

  const client = (quote.requests as unknown as { clients: { name: string; email: string } | null } | null)?.clients;
  if (!client?.email) return { error: "De klant heeft geen e-mailadres." };

  const { error } = await supabase
    .from("quotes")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", quoteId)
    .eq("status", "draft");
  if (error) return { error: "Versturen is mislukt." };
  await supabase.from("requests").update({ status: "offerte_verstuurd" }).eq("id", quote.request_id);

  const link = `${appUrl()}/q/${quote.public_token}`;
  const { data: company } = await supabase.from("company_settings").select("name, accent_color, address, vat_number").maybeSingle();
  const nr = quoteNumber(quote.number, quote.created_at);

  const res = await sendEmail({
    to: client.email,
    subject: `Uw offerte ${nr}`,
    html: emailHtml(
      company ?? { name: "Electro Technics", accent_color: "#ef4444" },
      `<p>Beste ${esc(client.name)},</p><p>Bedankt voor uw aanvraag. Uw offerte <strong>${esc(nr)}</strong> staat klaar. U kan ze online bekijken en er meteen op antwoorden.</p>`,
      { label: "Offerte bekijken", href: link },
    ),
  });

  revalidatePath(`/offertes/${quoteId}`);
  revalidatePath("/aanvragen");
  return {
    ok: true,
    link,
    emailed: res.ok,
    emailNote: res.skipped ? "Er is geen e-mail verstuurd: Resend is nog niet ingesteld. Gebruik de link hieronder." : res.error,
  };
}
