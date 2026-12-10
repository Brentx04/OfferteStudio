"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { appUrl, emailHtml, esc, sendEmail } from "@/lib/email";
import { getCompany } from "@/lib/company";
import { quoteNumber, quoteTotalsRounded } from "@/lib/money";
import { isFilled } from "@/lib/pricing";

export type SendQuoteResult = { ok?: true; error?: string; link?: string; emailed?: boolean; emailNote?: string };

// Finishes the draft: it becomes read-only, the card moves to "Offerte verstuurd"
// and the client gets an e-mail with a button to the public quote link.
export async function sendQuote(quoteId: string): Promise<SendQuoteResult> {
  const supabase = await createClient();

  const { data: quote } = await supabase
    .from("quotes")
    .select(
      "id, number, status, vat_rate, public_token, created_at, request_id, requests(clients(name, email)), quote_lines(id, quantity, unit_price, line_type, sourcing, external_amount)",
    )
    .eq("id", quoteId)
    .maybeSingle();
  if (!quote) return { error: "Offerte niet gevonden." };
  if (quote.status !== "draft") return { error: "Deze offerte is al verstuurd." };
  if (quote.quote_lines.length === 0) return { error: "Voeg minstens één regel toe voor je de offerte verstuurt." };

  // Lines with a quantity that still have no price block sending. Titles and pro memorie never do.
  const open = quote.quote_lines.filter((l) => {
    const type = l.line_type ?? "component";
    if (type === "titel" || type === "tekst" || l.quantity == null) return false;
    return !isFilled({ line_type: type, sourcing: l.sourcing, external_amount: l.external_amount });
  }).length;
  if (open > 0) {
    return { error: `Nog ${open} ${open === 1 ? "lijn" : "lijnen"} zonder prijs. Vul ze in of zet ze op pro memorie.` };
  }

  const client = (quote.requests as unknown as { clients: { name: string; email: string } | null } | null)?.clients;
  if (!client?.email) return { error: "De klant heeft geen e-mailadres." };

  // Snapshot of the rounded total, so later changes to prices or settings never move a sent quote.
  const totals = quoteTotalsRounded(quote.quote_lines, quote.vat_rate);

  const { error } = await supabase
    .from("quotes")
    .update({ status: "sent", sent_at: new Date().toISOString(), total_excl_vat: totals.exclRounded, rounding: totals.rounding })
    .eq("id", quoteId)
    .eq("status", "draft");
  if (error) return { error: "Versturen is mislukt." };
  await supabase.from("requests").update({ status: "offerte_verstuurd" }).eq("id", quote.request_id);

  const link = `${appUrl()}/q/${quote.public_token}`;
  const company = await getCompany();
  const nr = quoteNumber(quote.number, quote.created_at);

  const res = await sendEmail({
    to: client.email,
    subject: `Uw offerte ${nr}`,
    html: emailHtml(
      company,
      `<p>Beste ${esc(client.name)},</p><p>Bedankt voor uw aanvraag. Uw offerte <strong>${esc(nr)}</strong> staat klaar. U kan ze online bekijken en er meteen op antwoorden.</p>`,
      { label: "Offerte bekijken", href: link },
    ),
    fromName: company.name,
    idempotencyKey: `quote-sent/${quoteId}`,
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
