import "server-only";
import { eur, inclVat, round2 } from "@/lib/money";
import { buildEmail } from "@/lib/email";
import type { Company } from "@/lib/company";
import { periodLabel } from "@/lib/progress";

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

export function invoiceEmail(company: Company, p: InvoiceEmailParams): { subject: string; html: string; text: string } {
  const vat = round2((p.amountExcl * p.vatRate) / 100);
  const incl = inclVat(p.amountExcl, p.vatRate);
  const due = dateFmt.format(new Date(p.dueDate));

  const { html, text } = buildEmail(company, {
    preheader: `Voorschot van ${p.percentage}% bij offerte ${p.quoteNumber}: ${eur.format(incl)}, te betalen voor ${due}.`,
    kicker: `Factuur ${p.invoiceNumber}`,
    title: "Uw voorschotfactuur",
    greeting: `Beste ${p.clientName},`,
    paragraphs: [
      `Bedankt voor uw goedkeuring van offerte ${p.quoteNumber}. Hierbij ontvangt u de factuur voor het voorschot van ${p.percentage}%.`,
    ],
    highlight: { label: "Te betalen incl. btw", value: eur.format(incl), sub: `Uiterlijk ${due}` },
    facts: [
      { label: "Factuurnummer", value: p.invoiceNumber },
      { label: `Voorschot ${p.percentage}% excl. btw`, value: eur.format(p.amountExcl) },
      { label: `BTW ${p.vatRate}%`, value: eur.format(vat) },
      { label: "Totaal incl. btw", value: eur.format(incl), strong: true },
      { label: "Gestructureerde mededeling", value: p.reference, mono: true },
    ],
    button: { label: "Factuur bekijken", href: p.link },
    note: "Vermeld bij uw betaling de gestructureerde mededeling, dan verwerken we ze automatisch.",
  });

  return { subject: `Factuur ${p.invoiceNumber}: voorschot ${p.percentage}% bij offerte ${p.quoteNumber}`, html, text };
}

type StatementInvoiceEmailParams = {
  clientName: string;
  invoiceNumber: string;
  statementNumber: number;
  projectLabel: string;
  period: string;
  amountExcl: number;
  vatRate: number;
  dueDate: string;
  reference: string;
  link: string;
};

export function statementInvoiceEmail(company: Company, p: StatementInvoiceEmailParams): { subject: string; html: string; text: string } {
  const vat = round2((p.amountExcl * p.vatRate) / 100);
  const incl = inclVat(p.amountExcl, p.vatRate);
  const due = dateFmt.format(new Date(p.dueDate));
  const period = periodLabel(p.period);

  const { html, text } = buildEmail(company, {
    preheader: `Factuur voor vorderingsstaat ${p.statementNumber} (${period}): ${eur.format(incl)}, te betalen voor ${due}.`,
    kicker: `Factuur ${p.invoiceNumber}`,
    title: `Uw factuur voor vorderingsstaat ${p.statementNumber}`,
    greeting: `Beste ${p.clientName},`,
    paragraphs: [
      `Bedankt voor uw goedkeuring van vorderingsstaat ${p.statementNumber}. Hierbij ontvangt u de factuur voor de uitgevoerde werken van ${period}.`,
    ],
    highlight: { label: "Te betalen incl. btw", value: eur.format(incl), sub: `Uiterlijk ${due}` },
    facts: [
      { label: "Factuurnummer", value: p.invoiceNumber },
      { label: "Project", value: p.projectLabel },
      { label: "Periode", value: period },
      { label: "Bedrag excl. btw", value: eur.format(p.amountExcl) },
      { label: `BTW ${p.vatRate}%`, value: eur.format(vat) },
      { label: "Totaal incl. btw", value: eur.format(incl), strong: true },
      { label: "Gestructureerde mededeling", value: p.reference, mono: true },
    ],
    button: { label: "Factuur bekijken", href: p.link },
    note: "De vorderingsstaat vindt u als PDF bij de factuur. Vermeld bij uw betaling de gestructureerde mededeling, dan verwerken we ze automatisch.",
  });

  return { subject: `Factuur ${p.invoiceNumber}: vorderingsstaat ${p.statementNumber}`, html, text };
}
