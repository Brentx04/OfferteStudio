"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCompany } from "@/lib/company";
import { appUrl, sendEmail } from "@/lib/email";
import { isRealDate, loadInvoiceDocument } from "@/lib/invoice-data";
import { invoiceEmail } from "@/lib/invoice-email";

const MAX_TEXT = 4000;

function refresh(id: string) {
  revalidatePath(`/facturen/${id}`);
  revalidatePath("/facturen");
}

export async function updateInvoiceDocument(id: string, fd: FormData): Promise<{ ok?: true; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const text = (name: string) => {
    const v = fd.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const title = text("title");
  const intro = text("intro");
  const terms = text("terms");
  const footer = text("footer");
  const dueDate = text("due_date");

  for (const [label, value] of [["Titel", title], ["Inleiding", intro], ["Voorwaarden", terms], ["Voettekst", footer]] as const) {
    if (value.length > MAX_TEXT) return { error: `${label} is te lang (maximaal ${MAX_TEXT} tekens).` };
  }
  if (!title) return { error: "Geef het document een titel." };
  if (!isRealDate(dueDate)) return { error: "Kies een geldige vervaldatum." };

  // Emptied intro, terms and footer are stored as "" so the loader does not refill the defaults.
  const document = { title, intro, terms, footer, due_date: dueDate };

  const { data, error } = await supabase
    .from("invoices")
    .update({ document })
    .eq("id", id)
    .eq("status", "created")
    .select("id");
  if (error) return { error: "Opslaan is mislukt." };
  if (!data || data.length === 0) {
    const { data: row } = await supabase.from("invoices").select("status").eq("id", id).maybeSingle();
    return { error: row ? "Deze factuur kan niet meer aangepast worden." : "Factuur niet gevonden." };
  }

  refresh(id);
  return { ok: true };
}

export async function sendInvoice(id: string): Promise<{ ok?: true; error?: string; emailed?: boolean; emailNote?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const loaded = await loadInvoiceDocument(supabase, id, "id");
  if (!loaded) return { error: "Factuur niet gevonden." };
  const { invoice } = loaded;
  if (invoice.status === "paid") return { error: "Deze factuur is al betaald." };
  // A statement invoice has no public client page yet: it is sent by hand (see markInvoiceSent).
  if (invoice.kind === "vordering" || !invoice.publicToken) return { error: "Deze factuur heeft geen klantlink. Download de PDF en verstuur ze zelf." };
  if (!invoice.client?.email) return { error: "De klant heeft geen e-mailadres." };

  const company = await getCompany();
  const { subject, html, text } = invoiceEmail(company, {
    clientName: invoice.client.name,
    invoiceNumber: invoice.number,
    quoteNumber: invoice.quoteNumber,
    percentage: invoice.percentage,
    amountExcl: invoice.amountExcl,
    vatRate: invoice.vatRate,
    dueDate: invoice.dueDate,
    reference: invoice.reference,
    link: `${appUrl()}/q/${invoice.publicToken}/factuur`,
  });

  // Deliberate resend: a unique key per click, so an earlier send never blocks it.
  const res = await sendEmail({
    to: invoice.client.email,
    subject,
    html,
    text,
    fromName: company.name,
    idempotencyKey: `invoice-resend/${id}/${Date.now()}`,
  });

  let statusError = false;
  if (res.ok) {
    // Only from created: a resend keeps the original sent_at and never touches sent or paid.
    const { error } = await supabase
      .from("invoices")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "created");
    statusError = !!error;
  }

  refresh(id);
  if (statusError) return { error: "De e-mail is verstuurd, maar de status kon niet bijgewerkt worden." };

  let emailNote: string | undefined;
  if (!res.ok) {
    emailNote = res.skipped
      ? "Er is geen e-mail verstuurd: e-mail is nog niet ingesteld. Kopieer de link voor de klant."
      : (res.error ?? "De e-mail kon niet verstuurd worden.");
  }
  return { ok: true, emailed: res.ok, emailNote };
}

export async function markInvoicePaid(id: string): Promise<{ ok?: true; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const { data, error } = await supabase.from("invoices").update({ status: "paid" }).eq("id", id).in("status", ["created", "sent"]).select("id");
  if (error) return { error: "Opslaan is mislukt." };
  if (!data || data.length === 0) return { error: "Deze factuur is al betaald." };

  refresh(id);
  return { ok: true };
}

// For invoices that are sent outside the app (statement invoices): record that it went out.
export async function markInvoiceSent(id: string): Promise<{ ok?: true; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const { data, error } = await supabase
    .from("invoices")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "created")
    .select("id");
  if (error) return { error: "Opslaan is mislukt." };
  if (!data || data.length === 0) return { error: "Deze factuur is al verstuurd of betaald." };

  refresh(id);
  return { ok: true };
}
