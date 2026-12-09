import "server-only";
import { Resend } from "resend";

export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type SendResult = { ok: boolean; skipped?: boolean; error?: string };

// Sends through Resend. Without RESEND_API_KEY nothing is sent and the caller is told,
// so the app keeps working in development before the Resend domain exists.
export async function sendEmail(opts: { to: string; subject: string; html: string; fromName?: string; idempotencyKey?: string }): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn(`[email] RESEND_API_KEY not set, skipped "${opts.subject}"`);
    return { ok: false, skipped: true };
  }
  const resend = new Resend(key);
  const { error } = await resend.emails.send(
    {
    from: process.env.EMAIL_FROM ?? `${opts.fromName ?? "Offertestudio"} <onboarding@resend.dev>`,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    },
    opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

type Company = { name: string; accent_color: string; address?: string | null; logo_url?: string | null; vat_number?: string | null };

// Mail clients block data URLs, so only an https logo is shown as an image.
function header(company: Company, accent: string) {
  if (company.logo_url?.startsWith("https://")) {
    return `<img src="${esc(company.logo_url)}" height="36" alt="${esc(company.name)}" style="height:36px;width:auto;border:0;display:block">`;
  }
  const [first, ...rest] = company.name.trim().split(/\s+/);
  const label = esc(first ?? "") + (rest.length ? "<br>" + esc(rest.join(" ")) : "");
  return `<table cellpadding="0" cellspacing="0"><tr>
<td style="width:36px;height:36px;background:${esc(accent)}"></td>
<td style="padding-left:10px;font-weight:600;font-size:15px;line-height:1.1">${label}</td>
</tr></table>`;
}

// One simple, inline-styled layout (email clients ignore most CSS), in the house style.
export function emailHtml(company: Company, body: string, button?: { label: string; href: string }) {
  const accent = company.accent_color || "#ef4444";
  return `<!doctype html><html lang="nl-BE"><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#16181d">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:24px 0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;padding:32px">
<tr><td>
${header(company, accent)}
<div style="margin-top:28px;font-size:15px;line-height:1.55">${body}</div>
${
  button
    ? `<p style="margin:28px 0 8px"><a href="${esc(button.href)}" style="background:${esc(accent)};color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:600;display:inline-block">${esc(button.label)}</a></p>`
    : ""
}
<p style="margin-top:32px;border-top:1px solid #e3e5ea;padding-top:14px;color:#5f6673;font-size:12px">${esc(company.name)}${company.address ? " · " + esc(company.address) : ""}${company.vat_number ? " · BTW " + esc(company.vat_number) : ""}</p>
</td></tr></table></td></tr></table></body></html>`;
}
