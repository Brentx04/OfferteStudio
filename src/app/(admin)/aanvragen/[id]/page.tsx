import { isMissingWorkTypes } from "@/lib/work-types";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/arc/button/button";
import { ButtonLink } from "@/components/ui/button-link";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { InvoiceStatusBadge, QuoteStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { formatDate } from "@/lib/format";
import { eur, invoiceNumber, quoteNumber, round2 } from "@/lib/money";
import { createQuote } from "../actions";
import styles from "./detail.module.css";
import { Documents, type DossierDoc } from "./documents";
import { StatusSelect } from "./status-select";
import { WorkTypesEditor } from "./work-types-editor";

type Req = {
  id: string; title: string; notes: string | null; status: string; work_types: string[];
  clients: { name: string; email: string; phone: string | null; address: string | null; vat_number: string | null } | null;
  quotes: {
    id: string; number: number; version: number | null; status: string; created_at: string;
    invoices: Inv | Inv[] | null;
  }[];
};
type Inv = { id: string; number: number; status: string; amount_excl_vat: number; vat_rate: number; created_at: string };

export default async function RequestPage({ params }: PageProps<"/aanvragen/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const COLS = "id, title, notes, status, clients(name, email, phone, address, vat_number), quotes(id, number, version, status, created_at, invoices(id, number, status, amount_excl_vat, vat_rate, created_at))";
  let { data: req, error } = await supabase.from("requests").select(`${COLS}, work_types`).eq("id", id).maybeSingle<Req>();
  // Before migration 20261209120000 the column is missing: load the request without it.
  const hasWorkTypes = !isMissingWorkTypes(error);
  if (!hasWorkTypes) ({ data: req, error } = await supabase.from("requests").select(COLS).eq("id", id).maybeSingle<Req>());
  if (!req) notFound();

  // Dossier documents. Before migration 20261210090000 the table is missing: hide the section.
  const { data: docRows, error: docsError } = await supabase
    .from("request_documents")
    .select("id, kind, file_name, size_bytes, uploaded_at")
    .eq("request_id", id)
    .order("uploaded_at", { ascending: false });
  const docs: DossierDoc[] = (docRows ?? []).map((d) => ({
    id: d.id,
    kind: d.kind,
    file_name: d.file_name,
    size_bytes: d.size_bytes,
    date: formatDate(d.uploaded_at),
  }));

  const c = req.clients;
  const quotes = [...req.quotes].sort((a, b) => b.number - a.number);
  const latestVersion = Math.max(1, ...quotes.map((q) => q.version ?? 1));
  // Invoices via quotes (voorschot) plus those of the request's project (incl. vordering), deduped.
  const { data: project } = await supabase.from("projects").select("id").eq("request_id", id).limit(1).maybeSingle();
  const { data: projectInvoices } = project
    ? await supabase.from("invoices").select("id, number, status, amount_excl_vat, vat_rate, created_at").eq("project_id", project.id)
    : { data: null };
  const byId = new Map<string, Inv>();
  for (const inv of [
    ...quotes.flatMap((q) => (q.invoices ? (Array.isArray(q.invoices) ? q.invoices : [q.invoices]) : [])),
    ...((projectInvoices ?? []) as Inv[]),
  ]) byId.set(inv.id, inv);
  const invoices = [...byId.values()].sort((a, b) => b.number - a.number);
  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: "/aanvragen", label: "Aanvragen" }}
        title={req.title}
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
                <Link key={q.id} href={`/offertes/${q.id}`} className={`${ui.rowLink} ${(q.version ?? 1) < latestVersion ? styles.superseded : ""}`}>
                  <span className={ui.rowTitle}>
                    {quoteNumber(q.number, q.created_at)}
                    {latestVersion > 1 && <span className={styles.version}> v{q.version ?? 1}</span>}
                  </span>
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

        {!docsError && (
          <Section
            title="Documenten"
            hint="Lastenboek, meetstaat en plannen van dit dossier."
            action={<ButtonLink href={`/aanvragen/${req.id}/meetstaat`}>Meetstaat importeren</ButtonLink>}
          >
            <Documents requestId={req.id} docs={docs} />
          </Section>
        )}

        {hasWorkTypes && (
          <Section title="Soort werk">
            <div className={ui.card}>
              <WorkTypesEditor id={req.id} initial={req.work_types ?? []} />
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}
