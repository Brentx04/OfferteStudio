import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appUrl, buildEmail, sendEmail } from "@/lib/email";
import { getCompany } from "@/lib/company";

export type AdminNotification = {
  type: string;
  title: string;
  body?: string | null; // the client's own message, shown as a quote in the mail
  requestId?: string | null;
  quoteId?: string | null;
  requestTitle?: string | null; // kicker of the mail
};

// Writes the in-app notification and, only when ADMIN_NOTIFY_EMAIL is set, mails the admin.
// The company address in company_settings is deliberately never used here: it is a real address
// and test data must not reach it. Never throws: a failed mail is only logged.
export async function notifyAdmin(db: SupabaseClient, n: AdminNotification): Promise<void> {
  const { error } = await db.from("notifications").insert({
    type: n.type,
    title: n.title,
    request_id: n.requestId ?? null,
    quote_id: n.quoteId ?? null,
    body: n.body?.trim() || null,
  });
  if (error) console.error("[notify] insert failed", error.message);

  const to = process.env.ADMIN_NOTIFY_EMAIL?.trim();
  if (!to) return;
  try {
    const company = await getCompany();
    const href = n.quoteId ? `${appUrl()}/offertes/${n.quoteId}` : n.requestId ? `${appUrl()}/aanvragen/${n.requestId}` : `${appUrl()}/inbox`;
    const body = n.body?.trim();
    const minute = new Date().toISOString().slice(0, 16);
    const res = await sendEmail({
      to,
      subject: n.title,
      fromName: company.name,
      idempotencyKey: `notify/${n.type}/${n.quoteId ?? n.requestId ?? "none"}/${minute}`,
      ...buildEmail(company, {
        preheader: n.title,
        kicker: n.requestTitle ?? "Offertestudio",
        title: n.title,
        paragraphs: [body ? "Je klant liet het volgende weten." : "Er is een nieuwe melding in je inbox.", "Bekijk het in de offertestudio om te reageren."],
        quote: body ? { label: "Bericht van de klant", text: body } : undefined,
        button: { label: "Openen in de offertestudio", href },
        signoff: false,
        footerNote: "Interne melding van de offertestudio. Je krijgt ze omdat ADMIN_NOTIFY_EMAIL op dit adres staat.",
      }),
    });
    if (!res.ok && !res.skipped) console.error("[notify] mail failed", res.error);
  } catch (e) {
    console.error("[notify] mail failed", e instanceof Error ? e.message : e);
  }
}
