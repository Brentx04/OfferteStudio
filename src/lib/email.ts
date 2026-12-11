import "server-only";
import nodemailer from "nodemailer";
import { Resend } from "resend";

export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type SendResult = { ok: boolean; skipped?: boolean; error?: string };

type SendOpts = { to: string; subject: string; html: string; text?: string; fromName?: string; idempotencyKey?: string };

// Keys already sent by this server process: SMTP has no idempotency of its own, so a double
// click or a retry within the same process does not send the same mail twice.
const sentKeys = new Set<string>();

// SMTP (for example Gmail with an app password). Port 465 uses TLS, 587 upgrades with STARTTLS.
async function sendSmtp(opts: SendOpts): Promise<SendResult> {
  if (opts.idempotencyKey && sentKeys.has(opts.idempotencyKey)) return { ok: true };
  const port = Number(process.env.SMTP_PORT ?? 465);
  const user = process.env.SMTP_USER!;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user, pass: process.env.SMTP_PASS },
  });
  // Gmail only sends from the account itself (or a verified alias): the address is SMTP_USER
  // unless SMTP_FROM says otherwise. EMAIL_FROM is the Resend sender and is not used here.
  const from = process.env.SMTP_FROM ?? `${opts.fromName ?? "Offertestudio"} <${user}>`;
  try {
    await transport.sendMail({ from, to: opts.to, subject: opts.subject, html: opts.html, text: opts.text });
    if (opts.idempotencyKey) sentKeys.add(opts.idempotencyKey);
    return { ok: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[email] SMTP failed for "${opts.subject}": ${message}`);
    return { ok: false, error: "De e-mail kon niet verstuurd worden via SMTP." };
  }
}

// Sends through SMTP when SMTP_HOST, SMTP_USER and SMTP_PASS are set, else through Resend.
// With neither, nothing is sent and the caller is told, so the app keeps working in development.
export async function sendEmail(opts: SendOpts): Promise<SendResult> {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) return sendSmtp(opts);
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn(`[email] no SMTP or RESEND_API_KEY set, skipped "${opts.subject}"`);
    return { ok: false, skipped: true };
  }
  const resend = new Resend(key);
  const { error } = await resend.emails.send(
    {
    from: process.env.EMAIL_FROM ?? `${opts.fromName ?? "Offertestudio"} <onboarding@resend.dev>`,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    },
    opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Layout. E-mail clients (Gmail, Outlook, Apple Mail) ignore most CSS, so everything is a table
// with inline styles, 600 px wide, system fonts, and a button that works without images.

export type EmailCompany = {
  name: string;
  accent_color: string;
  address?: string | null;
  postal_code?: string | null;
  city?: string | null;
  vat_number?: string | null;
  email?: string | null;
  phone?: string | null;
  logo_url?: string | null;
};

export type EmailContent = {
  preheader: string; // preview text next to the subject in the inbox
  kicker?: string; // small label above the title, e.g. "Offerte OFF-2026-0085"
  title: string;
  greeting?: string; // "Beste Jan,"
  paragraphs: string[]; // plain text, escaped here
  highlight?: { label: string; value: string; sub?: string }; // the one number that matters
  facts?: { label: string; value: string; strong?: boolean; mono?: boolean }[];
  quote?: { label: string; text: string }; // e.g. the client's own remark
  button?: { label: string; href: string };
  note?: string; // small print under the button
  footerNote?: string; // why the reader gets this mail; defaults to the client wording
  signoff?: boolean; // "Met vriendelijke groeten", default true (off for internal mails)
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#16181d";
const MUTED = "#5f6673";
const LINE = "#e6e8ec";
const PANEL = "#f6f7f9";

const hex = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : "#d9000d");

/** White or near-black text on the accent, whichever reads better (WCAG luminance). */
function onAccent(accent: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(accent.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05 / (lum + 0.05)) >= ((lum + 0.05) / 0.05) ? "#ffffff" : INK;
}

function brand(company: EmailCompany, accent: string): string {
  // Mail clients block data URLs, so only an https logo is shown as an image.
  if (company.logo_url?.startsWith("https://")) {
    return `<img src="${esc(company.logo_url)}" height="40" alt="${esc(company.name)}" style="display:block;height:40px;width:auto;max-width:220px;border:0;outline:none;text-decoration:none">`;
  }
  const [first, ...rest] = company.name.trim().split(/\s+/);
  const label = esc(first ?? "") + (rest.length ? "<br>" + esc(rest.join(" ")) : "");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="34" height="34" bgcolor="${accent}" style="width:34px;height:34px;background:${accent};border-radius:3px;font-size:0;line-height:0">&nbsp;</td>
<td style="padding-left:10px;font-family:${FONT};font-size:14px;line-height:16px;font-weight:700;color:${INK}">${label}</td>
</tr></table>`;
}

function button(b: { label: string; href: string }, accent: string): string {
  const fg = onAccent(accent);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0"><tr>
<td bgcolor="${accent}" style="border-radius:8px;background:${accent}">
<a href="${esc(b.href)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:600;color:${fg};text-decoration:none;border-radius:8px">${esc(b.label)}&nbsp;&rarr;</a>
</td></tr></table>`;
}

function footer(company: EmailCompany): string {
  const place = [company.postal_code, company.city].filter(Boolean).join(" ");
  const lines = [
    [company.address, place].filter(Boolean).join(", "),
    [company.phone, company.email].filter(Boolean).join("  ·  "),
    company.vat_number ? `BTW ${company.vat_number}` : "",
  ].filter(Boolean);
  return `<p style="margin:0 0 4px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:700;color:${INK}">${esc(company.name)}</p>
${lines.map((l) => `<p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED}">${esc(l)}</p>`).join("\n")}`;
}

/** Full HTML for one e-mail in the house style. */
export function renderEmail(company: EmailCompany, c: EmailContent): string {
  const accent = hex(company.accent_color || "#d9000d");
  const p = (t: string) => `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:25px;color:${INK}">${esc(t)}</p>`;

  const highlight = c.highlight
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0"><tr>
<td bgcolor="${PANEL}" style="background:${PANEL};border-radius:10px;padding:20px 22px;border-left:4px solid ${accent}">
<p style="margin:0 0 6px;font-family:${FONT};font-size:13px;line-height:18px;color:${MUTED}">${esc(c.highlight.label)}</p>
<p style="margin:0;font-family:${FONT};font-size:30px;line-height:36px;font-weight:700;color:${INK};letter-spacing:-0.5px">${esc(c.highlight.value)}</p>
${c.highlight.sub ? `<p style="margin:6px 0 0;font-family:${FONT};font-size:13px;line-height:18px;color:${MUTED}">${esc(c.highlight.sub)}</p>` : ""}
</td></tr></table>`
    : "";

  const facts = c.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;border-collapse:collapse">
${c.facts
  .map(
    (f, i) => `<tr>
<td style="padding:11px 12px 11px 0;${i ? `border-top:1px solid ${LINE};` : ""}font-family:${FONT};font-size:14px;line-height:20px;color:${MUTED}">${esc(f.label)}</td>
<td align="right" style="padding:11px 0;${i ? `border-top:1px solid ${LINE};` : ""}font-family:${f.mono ? "'SFMono-Regular',Consolas,'Liberation Mono',monospace" : FONT};font-size:14px;line-height:20px;color:${INK};${f.strong ? "font-weight:700;" : ""}white-space:nowrap">${esc(f.value)}</td>
</tr>`,
  )
  .join("\n")}
</table>`
    : "";

  const quote = c.quote
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0"><tr>
<td style="border-left:3px solid ${LINE};padding:4px 0 4px 16px">
<p style="margin:0 0 4px;font-family:${FONT};font-size:13px;line-height:18px;color:${MUTED}">${esc(c.quote.label)}</p>
<p style="margin:0;font-family:${FONT};font-size:15px;line-height:23px;color:${INK};font-style:italic">${esc(c.quote.text)}</p>
</td></tr></table>`
    : "";

  const fallback = c.button
    ? `<p style="margin:18px 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED}">Werkt de knop niet? Kopieer dan deze link in uw browser:<br><a href="${esc(c.button.href)}" style="color:${MUTED};text-decoration:underline;word-break:break-all">${esc(c.button.href)}</a></p>`
    : "";

  return `<!doctype html>
<html lang="nl-BE" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.title)}</title>
<style>
  @media (max-width:620px){ .card{padding:28px 22px !important} .title{font-size:22px !important;line-height:28px !important} }
  a{color:inherit}
</style>
</head>
<body style="margin:0;padding:0;background:#eef0f3;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all">${esc(c.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef0f3" style="background:#eef0f3">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
<tr><td style="padding:0 4px 16px">${brand(company, accent)}</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${LINE}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td height="5" bgcolor="${accent}" style="height:5px;background:${accent};font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td class="card" style="padding:36px 40px 36px">
${c.kicker ? `<p style="margin:0 0 8px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;color:${accent};letter-spacing:0.2px">${esc(c.kicker)}</p>` : ""}
<h1 class="title" style="margin:0 0 20px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:700;color:${INK};letter-spacing:-0.3px">${esc(c.title)}</h1>
${c.greeting ? p(c.greeting) : ""}
${c.paragraphs.map(p).join("\n")}
${highlight}
${facts}
${quote}
${c.button ? button(c.button, accent) : ""}
${c.note ? `<p style="margin:22px 0 0;font-family:${FONT};font-size:14px;line-height:21px;color:${MUTED}">${esc(c.note)}</p>` : ""}
${fallback}
${c.signoff === false ? "" : `<p style="margin:32px 0 0;font-family:${FONT};font-size:16px;line-height:25px;color:${INK}">Met vriendelijke groeten,<br><strong>${esc(company.name)}</strong></p>`}
</td></tr>
</table>
</td></tr>
<tr><td style="padding:24px 8px 0">
${footer(company)}
<p style="margin:14px 0 0;font-family:${FONT};font-size:11px;line-height:16px;color:#8a909b">${esc(c.footerNote ?? `U ontvangt deze e-mail omdat u bij ${company.name} een offerte aanvroeg.`)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Plain-text version of the same e-mail (better deliverability, readable in any client). */
export function renderEmailText(company: EmailCompany, c: EmailContent): string {
  const out: string[] = [];
  if (c.kicker) out.push(c.kicker);
  out.push(c.title, "");
  if (c.greeting) out.push(c.greeting, "");
  for (const t of c.paragraphs) out.push(t, "");
  if (c.highlight) out.push(`${c.highlight.label}: ${c.highlight.value}${c.highlight.sub ? ` (${c.highlight.sub})` : ""}`, "");
  if (c.facts?.length) out.push(...c.facts.map((f) => `${f.label}: ${f.value}`), "");
  if (c.quote) out.push(`${c.quote.label}: "${c.quote.text}"`, "");
  if (c.button) out.push(`${c.button.label}: ${c.button.href}`, "");
  if (c.note) out.push(c.note, "");
  out.push("Met vriendelijke groeten,", company.name, "");
  const place = [company.postal_code, company.city].filter(Boolean).join(" ");
  out.push(...[[company.address, place].filter(Boolean).join(", "), [company.phone, company.email].filter(Boolean).join(" · "), company.vat_number ? `BTW ${company.vat_number}` : ""].filter(Boolean));
  return out.join("\n");
}

/** HTML and text together, ready for sendEmail. */
export const buildEmail = (company: EmailCompany, c: EmailContent) => ({ html: renderEmail(company, c), text: renderEmailText(company, c) });
