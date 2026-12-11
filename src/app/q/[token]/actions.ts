"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, buildEmail, sendEmail } from "@/lib/email";
import { getCompany } from "@/lib/company";
import { loadInvoiceDocument } from "@/lib/invoice-data";
import { invoiceEmail } from "@/lib/invoice-email";
import { quoteExclBasis, quoteNumber, round2 } from "@/lib/money";
import { linkQuoteToProject } from "@/lib/progress";
import { notifyAdmin } from "@/lib/notify";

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
      .select("id, number, status, vat_rate, total_excl_vat, created_at, request_id, requests(title, clients(name, email)), quote_lines(quantity, unit_price)")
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

  // First approved quote of the request starts a project. Later ones become meerwerk of that project.
  const linked = await linkQuoteToProject(supabase, { id: quote.id, request_id: quote.request_id, title: clientOf(quote)?.title ?? "Project" });
  if (linked.error) console.error("[approve] project link failed", linked.error);

  // 10% invoice. One per quote (unique quote_id), so it can never be created twice.
  // Based on the rounded total the client sees (snapshot), not on the raw sum of the lines.
  // A statement invoice (kind vordering) does not deduct this advance: business rule not decided yet.
  const amount = round2(quoteExclBasis(quote as unknown as Parameters<typeof quoteExclBasis>[0]) * 0.1);
  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .upsert(
      { quote_id: quote.id, percentage: 10, amount_excl_vat: amount, vat_rate: quote.vat_rate },
      { onConflict: "quote_id", ignoreDuplicates: true },
    )
    .select("id, number")
    .maybeSingle();
  if (invoiceError) console.error("[approve] invoice upsert failed", invoiceError);
  // The advance belongs to the project too (also when the invoice already existed).
  if (linked.projectId) await supabase.from("invoices").update({ project_id: linked.projectId }).eq("quote_id", quote.id);

  await notifyAdmin(supabase, {
    type: "quote_approved",
    title: `Offerte ${quoteNumber(quote.number, quote.created_at)} is goedgekeurd`,
    requestId: quote.request_id,
    quoteId: quote.id,
    requestTitle: clientOf(quote)?.title,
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
        text: mail.text,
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
  await notifyAdmin(supabase, {
    type: "question",
    title: `Nieuwe vraag over ${quoteNumber(quote.number, quote.created_at)}`,
    body: text,
    requestId: quote.request_id,
    quoteId: quote.id,
    requestTitle: clientOf(quote)?.title,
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
  await notifyAdmin(supabase, {
    type: revision ? "revision_request" : "quote_rejected",
    title: revision ? `Aangepaste offerte gevraagd voor ${nr}: klant contacteren` : `Offerte ${nr} is geweigerd`,
    body: text,
    requestId: quote.request_id,
    quoteId: quote.id,
    requestTitle: clientOf(quote)?.title,
  });

  const info = clientOf(quote);
  if (revision && info?.clients?.email) {
    await sendEmail({
      to: info.clients.email,
      subject: `We maken een aangepaste offerte voor u (${nr})`,
      fromName: company.name,
      idempotencyKey: `revision-confirmation/${quote.id}`,
      ...buildEmail(company, {
        preheader: `We hebben uw vraag om een aangepaste offerte voor ${nr} goed ontvangen.`,
        kicker: `Offerte ${nr}`,
        title: "We passen uw offerte aan",
        greeting: `Beste ${info.clients.name},`,
        paragraphs: [
          "Bedankt om ons te laten weten wat u anders wilt. We hebben uw vraag om een aangepaste offerte goed ontvangen.",
          "We nemen binnenkort contact met u op om de wijzigingen te bespreken. Daarna ontvangt u de nieuwe offerte per e-mail.",
        ],
        quote: text ? { label: "Uw opmerking", text } : undefined,
      }),
    });
  }
  return { ok: true };
}
