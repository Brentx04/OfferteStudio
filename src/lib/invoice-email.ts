import "server-only";
import { eur, inclVat, round2 } from "@/lib/money";
import { emailHtml, esc } from "@/lib/email";
import type { Company } from "@/lib/company";

const dateFmt = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long", year: "numeric" });

type InvoiceEmailParams = {
  clientName: string;
  invoiceNumber: string;
  quoteNumber: string;
  percentage: number;
  amountExcl: number;
  vatRate: number;
  dueDate: string;
  reference: string;
  link: string;
};

export function invoiceEmail(company: Company, p: InvoiceEmailParams): { subject: string; html: string } {
  const vat = round2((p.amountExcl * p.vatRate) / 100);
  const incl = inclVat(p.amountExcl, p.vatRate);

  const th = "padding:8px 12px 8px 0;text-align:left;font-weight:400;color:#5f6673;border-top:1px solid #e3e5ea";
  const td = "padding:8px 0;text-align:right;border-top:1px solid #e3e5ea;color:#16181d";
  const row = (label: string, value: string, strong = false) =>
    `<tr><th scope="row" style="${th}">${esc(label)}</th><td style="${td}${strong ? ";font-weight:700" : ""}">${esc(value)}</td></tr>`;

  const body = `<p style="margin:0 0 14px">Beste ${esc(p.clientName)},</p>
<p style="margin:0 0 14px">Bedankt voor uw goedkeuring. Hieronder vindt u de factuur voor het voorschot van ${esc(String(p.percentage))}%.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:18px 0 0">
${row("Factuurnummer", p.invoiceNumber)}
${row("Voorschot excl. btw", eur.format(p.amountExcl))}
${row(`BTW ${p.vatRate}%`, eur.format(vat))}
${row("Te betalen incl. btw", eur.format(incl), true)}
${row("Vervaldatum", dateFmt.format(new Date(p.dueDate)))}
${row("Gestructureerde mededeling", p.reference)}
</table>`;

  return {
    subject: `Factuur ${p.invoiceNumber}: voorschot ${p.percentage}% bij offerte ${p.quoteNumber}`,
    html: emailHtml(company, body, { label: "Factuur bekijken", href: p.link }),
  };
}
