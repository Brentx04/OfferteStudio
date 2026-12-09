import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/arc/button/button";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { InvoiceStatusBadge, QuoteStatusBadge, RequestStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { eur, invoiceNumber, quoteNumber, round2 } from "@/lib/money";
import { createQuote } from "../actions";
import styles from "./detail.module.css";
import { StatusSelect } from "./status-select";

type Req = {
  id: string; title: string; notes: string | null; status: string;
  clients: { name: string; email: string; phone: string | null; address: string | null; vat_number: string | null } | null;
  quotes: {
    id: string; number: number; status: string; created_at: string;
    invoices: Inv | Inv[] | null;
  }[];
};
type Inv = { id: string; number: number; status: string; amount_excl_vat: number; vat_rate: number; created_at: string };

export default async function RequestPage({ params }: PageProps<"/aanvragen/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: req } = await supabase
    .from("requests")
    .select("id, title, notes, status, clients(name, email, phone, address, vat_number), quotes(id, number, status, created_at, invoices(id, number, status, amount_excl_vat, vat_rate, created_at))")
    .eq("id", id)
    .maybeSingle<Req>();
  if (!req) notFound();

  const c = req.clients;
  const quotes = [...req.quotes].sort((a, b) => b.number - a.number);
  const invoices = quotes
    .flatMap((q) => (q.invoices ? (Array.isArray(q.invoices) ? q.invoices : [q.invoices]) : []))
    .sort((a, b) => b.number - a.number);
  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: "/aanvragen", label: "Aanvragen" }}
        title={req.title}
        badge={<RequestStatusBadge status={req.status} />}
        description={c ? `Aanvraag van ${c.name}` : undefined}
        action={<StatusSelect id={req.id} status={req.status} />}
      />

      <div className={styles.layout}>
        <Section
          title="Offertes"
          hint={quotes.length === 0 ? "Maak een eerste offerte om verder te gaan." : undefined}
        >
          {quotes.length === 0 ? (
            <div className={ui.group}>
              <p className={ui.emptyText}>Nog geen offertes voor deze aanvraag.</p>
            </div>
          ) : (
            <div className={ui.group}>
              {quotes.map((q) => (
                <Link key={q.id} href={`/offertes/${q.id}`} className={ui.rowLink}>
                  <span className={ui.rowTitle}>{quoteNumber(q.number, q.created_at)}</span>
                  <div className={ui.rowEnd}>
                    <QuoteStatusBadge status={q.status} />
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          )}
          <form action={createQuote.bind(null, req.id)}>
            <Button type="submit">
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Offerte maken
            </Button>
          </form>
        </Section>

        {invoices.length > 0 && (
          <Section title="Facturen">
            <div className={ui.group}>
              {invoices.map((inv) => (
                <Link key={inv.id} href={`/facturen/${inv.id}`} className={`${ui.rowLink} ${styles.invRow}`}>
                  <span className={`${ui.rowTitle} ${styles.invNumber}`}>{invoiceNumber(inv.number, inv.created_at)}</span>
                  <div className={`${ui.rowEnd} ${styles.invEnd}`}>
                    <span className={ui.num}>{eur.format(round2(Number(inv.amount_excl_vat) * (1 + Number(inv.vat_rate) / 100)))}</span>
                    <InvoiceStatusBadge status={inv.status} />
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          </Section>
        )}

        <Section title="Klant">
          <div className={ui.card}>
            <p className={styles.name}>{c?.name}</p>
            <dl className={styles.info}>
              <div><dt>E-mail</dt><dd>{c?.email}</dd></div>
              {c?.phone && <div><dt>Telefoon</dt><dd>{c.phone}</dd></div>}
              {c?.address && <div><dt>Adres</dt><dd>{c.address}</dd></div>}
              {c?.vat_number && <div><dt>BTW-nummer</dt><dd>{c.vat_number}</dd></div>}
            </dl>
            {req.notes && <p className={styles.notes}>{req.notes}</p>}
          </div>
        </Section>
      </div>
    </div>
  );
}
