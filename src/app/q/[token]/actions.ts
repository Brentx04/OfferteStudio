"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, emailHtml, esc, sendEmail } from "@/lib/email";
import { getCompany } from "@/lib/company";
import { loadInvoiceDocument } from "@/lib/invoice-data";
import { invoiceEmail } from "@/lib/invoice-email";
import { quoteNumber, quoteTotals, round2 } from "@/lib/money";

export type ClientActionResult = { ok?: true; error?: string };

// The public token is the only credential here, so every action re-checks the quote's state in the
// database and only moves it forward from "sent". Double clicks and replays cannot act twice.

// A public_token is two uuids without dashes: 64 lowercase hex characters.
const TOKEN = /^[a-f0-9]{64}$/;

async function load(token: string) {
  const supabase = createAdminClient();
  if (!TOKEN.test(token)) return { supabase, quote: null, company: await getCompany() };
  const [{ data: quote }, company] = await Promise.all([
    supabase
      .from("quotes")
      .select("id, number, status, vat_rate, created_at, request_id, requests(title, clients(name, email)), quote_lines(quantity, unit_price)")
      .eq("public_token", token)
      .maybeSingle(),
    getCompany(),
  ]);
  return { supabase, quote, company };
}

type Loaded = Awaited<ReturnType<typeof load>>;
const clientOf = (q: NonNullable<Loaded["quote"]>) =>
  (q.requests as unknown as { title: string; clients: { name: string; email: string } | null } | null) ?? null;

export async function approveQuote(token: string): Promise<ClientActionResult> {
  const { supabase, quote, company } = await load(token);
  if (!quote) return { error: "Offerte niet gevonden." };

  // Atomic guard: only one request can move the quote from "sent" to "approved".
  const { data: moved } = await supabase
    .from("quotes")
    .update({ status: "approved", decided_at: new Date().toISOString() })
    .eq("id", quote.id)
    .eq("status", "sent")
    .select("id");
  if (!moved?.length) return { error: "Deze offerte is al beantwoord." };

  await supabase.from("requests").update({ status: "goedgekeurd" }).eq("id", quote.request_id);

  // 10% invoice. One per quote (unique quote_id), so it can never be created twice.
  const totals = quoteTotals(quote.quote_lines, quote.vat_rate);
  const amount = round2(totals.excl * 0.1);
  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .upsert(
      { quote_id: quote.id, percentage: 10, amount_excl_vat: amount, vat_rate: quote.vat_rate },
      { onConflict: "quote_id", ignoreDuplicates: true },
    )
    .select("id, number")
    .maybeSingle();
  if (invoiceError) console.error("[approve] invoice upsert failed", invoiceError);

  await supabase.from("notifications").insert({
    type: "quote_approved",
    title: `Offerte ${quoteNumber(quote.number, quote.created_at)} is goedgekeurd`,
    request_id: quote.request_id,
    quote_id: quote.id,
  });

  const info = clientOf(quote);
  if (invoice && info?.clients?.email) {
    // Number and due date come from the same loader the invoice page uses.
    const loaded = await loadInvoiceDocument(supabase, invoice.id, "id");
    if (loaded) {
      const inv = loaded.invoice;
      const mail = invoiceEmail(company, {
        clientName: info.clients.name,
        invoiceNumber: inv.number,
        quoteNumber: inv.quoteNumber,
        percentage: inv.percentage,
        amountExcl: inv.amountExcl,
        vatRate: inv.vatRate,
        dueDate: inv.dueDate,
        reference: inv.reference,
        link: `${appUrl()}/q/${token}/factuur`,
      });
      const res = await sendEmail({
        to: info.clients.email,
        subject: mail.subject,
        html: mail.html,
        fromName: company.name,
        idempotencyKey: `invoice/${invoice.id}`,
      });
      if (res.ok) await supabase.from("invoices").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", invoice.id);
    }
  }
  return { ok: true };
}

export async function askQuestion(token: string, body: string): Promise<ClientActionResult> {
  const text = body.trim();
  if (!text) return { error: "Schrijf eerst je vraag." };
  if (text.length > 4000) return { error: "Je vraag is te lang (maximaal 4000 tekens)." };

  const { supabase, quote } = await load(token);
  if (!quote) return { error: "Offerte niet gevonden." };
  if (quote.status !== "sent") return { error: "Over deze offerte kan je geen vragen meer stellen." };

  const { error } = await supabase.from("messages").insert({ quote_id: quote.id, type: "question", body: text });
  if (error) return { error: "Je vraag kon niet verstuurd worden." };
  await supabase.from("notifications").insert({
    type: "question",
    title: `Nieuwe vraag over ${quoteNumber(quote.number, quote.created_at)}`,
    request_id: quote.request_id,
    quote_id: quote.id,
  });
  return { ok: true };
}

// The reason is optional. "confirm" rejects for good; "revision" asks for an adjusted quote.
export async function rejectQuote(token: string, reason: string, mode: "confirm" | "revision"): Promise<ClientActionResult> {
  const text = reason.trim().slice(0, 4000);
  const { supabase, quote, company } = await load(token);
  if (!quote) return { error: "Offerte niet gevonden." };

  const revision = mode === "revision";
  const { data: moved } = await supabase
    .from("quotes")
    .update({ status: revision ? "revision_requested" : "rejected", decided_at: new Date().toISOString() })
    .eq("id", quote.id)
    .eq("status", "sent")
    .select("id");
  if (!moved?.length) return { error: "Deze offerte is al beantwoord." };

  const nr = quoteNumber(quote.number, quote.created_at);
  await supabase.from("requests").update({ status: revision ? "te_contacteren" : "afgekeurd" }).eq("id", quote.request_id);
  if (text || revision) {
    await supabase.from("messages").insert({
      quote_id: quote.id,
      type: revision ? "revision_request" : "rejection",
      body: text || null,
    });
  }
  await supabase.from("notifications").insert({
    type: revision ? "revision_request" : "quote_rejected",
    title: revision ? `Aangepaste offerte gevraagd voor ${nr}: klant contacteren` : `Offerte ${nr} is geweigerd`,
    request_id: quote.request_id,
    quote_id: quote.id,
  });

  const info = clientOf(quote);
  if (revision && info?.clients?.email) {
    await sendEmail({
      to: info.clients.email,
      subject: `We maken een aangepaste offerte voor u (${nr})`,
      fromName: company.name,
      idempotencyKey: `revision-confirmation/${quote.id}`,
      html: emailHtml(
        company,
        `<p>Beste ${esc(info.clients.name)},</p><p>We hebben uw aanvraag voor een aangepaste offerte ontvangen. We nemen binnenkort contact met u op.</p>${text ? `<p style="color:#5f6673">Uw opmerking: ${esc(text)}</p>` : ""}`,
      ),
    });
  }
  return { ok: true };
}
