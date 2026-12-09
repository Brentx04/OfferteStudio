import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { QuoteStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { eur, lineTotal, quoteNumber, quoteTotals } from "@/lib/money";
import { appUrl } from "@/lib/email";
import { AddComponent, PreviewButton, SendQuote, QuantityInput, RemoveLine, LineName, MoveLine } from "./builder-parts";
import { loadQuoteDocument } from "@/lib/quote-data";
import { DocumentEditor } from "./doc-editor";
import styles from "./builder.module.css";

type Atom = { name: string; sku: string | null; unit_price: number; quantity: number };
type Quote = {
  id: string; number: number; status: string; public_token: string; vat_rate: number; intro_text: string | null; terms_text: string | null; document: { title?: string; footer?: string } | null;
  valid_until: string | null; created_at: string;
  requests: { id: string; title: string; clients: { name: string; email: string } | null } | null;
  quote_lines: { id: string; name: string; quantity: number; unit_price: number; position: number; atoms_snapshot: Atom[] }[];
};

export default async function QuotePage({ params }: PageProps<"/offertes/[id]">) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: quote }, { data: comps }, loaded] = await Promise.all([
    supabase
      .from("quotes")
      .select("id, number, status, public_token, vat_rate, intro_text, terms_text, document, valid_until, created_at, requests(id, title, clients(name, email)), quote_lines(id, name, quantity, unit_price, position, atoms_snapshot)")
      .eq("id", id)
      .maybeSingle<Quote>(),
    supabase.from("components").select("id, name").order("name"),
    loadQuoteDocument(supabase, id),
  ]);
  if (!quote) notFound();

  const lines = [...quote.quote_lines].sort((a, b) => a.position - b.position);
  const totals = quoteTotals(lines, quote.vat_rate);
  const editable = quote.status === "draft";
  const client = quote.requests?.clients;

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: `/aanvragen/${quote.requests?.id}`, label: quote.requests?.title ?? "Aanvraag" }}
        title={`Offerte ${quoteNumber(quote.number, quote.created_at)}`}
        badge={<QuoteStatusBadge status={quote.status} />}
        description={
          editable
            ? `Voor ${client?.name ?? "de klant"}. Volg de vier stappen: componenten toevoegen, teksten nakijken, voorbeeld bekijken en versturen.`
            : `Voor ${client?.name ?? "de klant"}. Deze offerte is verstuurd en kan niet meer aangepast worden.`
        }
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          <Section
            id="componenten"
            step={editable ? 1 : undefined}
            title="Componenten"
            hint={editable ? "Kies de componenten voor deze offerte en stel het aantal in." : undefined}
          >
            <div className={styles.lines}>
              {lines.length === 0 && <p className={styles.noLines}>Nog geen componenten. Kies hieronder een component om te starten.</p>}
              {lines.map((l, i) => (
                <div key={l.id} className={`${styles.line} ${editable ? "" : styles.lineNoEdit}`}>
                  <div className={styles.lineName}>
                    {editable ? <LineName quoteId={quote.id} lineId={l.id} name={l.name} /> : <div className={styles.lineTitle}>{l.name}</div>}
                    {l.atoms_snapshot.length > 0 && (
                      <ul className={styles.atoms}>
                        {l.atoms_snapshot.map((a, i) => (
                          <li key={i}>{a.name}{Number(a.quantity) !== 1 ? ` (${Number(a.quantity)}×)` : ""}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {editable ? <QuantityInput quoteId={quote.id} lineId={l.id} quantity={Number(l.quantity)} /> : <span className={styles.cell}>{Number(l.quantity)} ×</span>}
                  <span className={`${styles.cell} ${styles.price}`}>{eur.format(Number(l.unit_price))}</span>
                  <span className={`${styles.cell} ${styles.lineTotal}`}>{eur.format(lineTotal(l))}</span>
                  {editable && (
                    <div className={styles.lineActions}>
                      <MoveLine quoteId={quote.id} lineId={l.id} name={l.name} first={i === 0} last={i === lines.length - 1} />
                      <RemoveLine quoteId={quote.id} lineId={l.id} name={l.name} />
                    </div>
                  )}
                </div>
              ))}
              {editable && <AddComponent quoteId={quote.id} options={(comps ?? []).map((c) => ({ value: c.id, label: c.name }))} />}
            </div>
          </Section>

          {editable && (
            <Section id="document" step={2} title="Document" hint="Pas de teksten aan. Het voorbeeld onder het formulier verandert meteen mee.">
              {loaded ? (
                <DocumentEditor
                  quoteId={quote.id}
                  vatRate={Number(quote.vat_rate)}
                  validUntil={quote.valid_until}
                  intro={quote.intro_text}
                  terms={quote.terms_text}
                  title={quote.document?.title ?? null}
                  footer={quote.document?.footer ?? null}
                  doc={loaded.doc}
                />
              ) : (
                <p className={ui.error} role="alert">Het voorbeeld kon niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>
              )}
            </Section>
          )}
        </div>

        <aside className={`${ui.card} ${styles.aside}`} aria-label="Totaal en versturen">
          <div className={styles.totals}>
            <h2 className={styles.totalsTitle}>Totaal</h2>
            <div className={styles.row}><span>Excl. btw</span><span>{eur.format(totals.excl)}</span></div>
            <div className={styles.row}><span>BTW {Number(quote.vat_rate)}%</span><span>{eur.format(totals.vat)}</span></div>
            <div className={`${styles.row} ${styles.rowTotal}`}><span>Incl. btw</span><span>{eur.format(totals.incl)}</span></div>
          </div>

          {editable && (
            <div className={styles.stepBlock}>
              <div className={styles.stepHead}><span className={ui.step} aria-hidden="true">3</span> Voorbeeld bekijken</div>
              <p className={styles.stepText}>Controleer hoe de offerte eruitziet op papier.</p>
              <PreviewButton href={`/offertes/${quote.id}/voorbeeld`} />
            </div>
          )}

          <div className={styles.stepBlock}>
            <div className={styles.stepHead}>
              {editable && <span className={ui.step} aria-hidden="true">4</span>}
              {editable ? "Versturen naar de klant" : "Offerte voor de klant"}
            </div>
            <SendQuote quoteId={quote.id} status={quote.status} hasLines={lines.length > 0} clientEmail={client?.email} link={`${appUrl()}/q/${quote.public_token}`} />
            {!editable && <PreviewButton href={`/offertes/${quote.id}/voorbeeld`} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
