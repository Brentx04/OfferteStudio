import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { QuoteStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { eur, lineTotal, quoteNumber, round2, totalsFromExcl } from "@/lib/money";
import { loadCatalog } from "@/lib/calc/server";
import { componentCost, quoteMargins, salePrice } from "@/lib/pricing";
import { appUrl } from "@/lib/email";
import { AddComponent, PreviewButton, SendQuote, QuantityInput, RemoveLine, LineName, MoveLine } from "./builder-parts";
import { loadQuoteDocument } from "@/lib/quote-data";
import { DocumentEditor } from "./doc-editor";
import { CalcTable } from "./calc-table";
import type { CalcComponent, CalcLine } from "./line-editor";
import { MarginsForm } from "./margins-form";
import styles from "./builder.module.css";

type Atom = { name: string; sku: string | null; unit_price: number; quantity: number };
type Margin = number | string | null;
type QuoteLine = {
  id: string; name: string; quantity: number | null; unit_price: number | null; position: number; atoms_snapshot: Atom[];
  line_type: string; position_code: string | null; depth: number; meetcode: string | null; unit: string | null;
  sourcing: string; external_supplier: string | null; price_request_status: string | null; external_amount: number | null;
  external_document_id: string | null; component_id: string | null;
  cost_materiaal: number; cost_arbeid: number; cost_onderaanneming: number; cost_materieel: number; labor_hours: number;
  supplier_articles: { article_number: string; description: string; price: number; price_date: string } | null;
  request_documents: { file_name: string } | null;
};
type Quote = {
  id: string; number: number; status: string; public_token: string; vat_rate: number; intro_text: string | null; terms_text: string | null; document: { title?: string; footer?: string } | null;
  valid_until: string | null; created_at: string;
  total_excl_vat: number | string | null; rounding: number | string | null;
  margin_materiaal: Margin; margin_arbeid: Margin; margin_onderaanneming: Margin; margin_materieel: Margin;
  requests: { id: string; title: string; clients: { name: string; email: string } | null } | null;
  quote_lines: QuoteLine[];
};

export default async function QuotePage({ params }: PageProps<"/offertes/[id]">) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: quote }, { data: comps }, loaded, catalog] = await Promise.all([
    supabase
      .from("quotes")
      .select("id, number, status, public_token, vat_rate, intro_text, terms_text, document, valid_until, created_at, total_excl_vat, rounding, margin_materiaal, margin_arbeid, margin_onderaanneming, margin_materieel, requests(id, title, clients(name, email)), quote_lines(id, name, quantity, unit_price, position, atoms_snapshot, line_type, position_code, depth, meetcode, unit, sourcing, external_supplier, price_request_status, external_amount, external_document_id, component_id, cost_materiaal, cost_arbeid, cost_onderaanneming, cost_materieel, labor_hours, supplier_articles(article_number, description, price, price_date), request_documents(file_name))")
      .eq("id", id)
      .maybeSingle<Quote>(),
    supabase.from("components").select("id, name, category, catalog_group").order("name"),
    loadQuoteDocument(supabase, id),
    loadCatalog(supabase),
  ]);
  if (!quote) notFound();

  const lines = [...quote.quote_lines].sort((a, b) => a.position - b.position);
  // Lines without a quantity or price (meetstaat lines still to fill in) count as 0.
  const exactExcl = round2(lines.reduce((s, l) => s + lineTotal({ quantity: l.quantity ?? 0, unit_price: l.unit_price ?? 0 }), 0));
  // Same numbers as the client page: the snapshot of a sent quote, else the rounded total of the lines.
  const calcd = totalsFromExcl(exactExcl, quote.vat_rate);
  const totals = quote.total_excl_vat != null
    ? (() => {
        const exclRounded = round2(Number(quote.total_excl_vat));
        const vat = round2((exclRounded * Number(quote.vat_rate)) / 100);
        return { excl: exactExcl, rounding: quote.rounding != null ? Number(quote.rounding) : round2(exclRounded - exactExcl), exclRounded, vat, incl: round2(exclRounded + vat) };
      })()
    : calcd;
  const signed = (n: number) => (n < 0 ? `−${eur.format(Math.abs(n))}` : eur.format(n));
  const isCalc = lines.some((l) => ["titel", "tekst", "open"].includes(l.line_type) || l.position_code);
  const margins = quoteMargins(quote, catalog.defaults);
  const calcTotals = lines.reduce(
    (t, l) => {
      const q = Number(l.quantity ?? 0);
      // Free-price lines have no cost split; they stay out of the cost and margin figures.
      if (l.line_type === "vrije_prijs" && l.sourcing !== "extern") return { ...t, free: t.free + 1, freeSale: t.freeSale + q * Number(l.unit_price ?? 0), hours: t.hours };
      const unitCost = Number(l.cost_materiaal) + Number(l.cost_arbeid) + Number(l.cost_onderaanneming) + Number(l.cost_materieel);
      return { ...t, cost: t.cost + q * unitCost, hours: t.hours + q * Number(l.labor_hours) };
    },
    { cost: 0, hours: 0, free: 0, freeSale: 0 },
  );
  const calcLines: CalcLine[] = isCalc
    ? lines.map((l) => ({
        id: l.id,
        line_type: l.line_type,
        position_code: l.position_code,
        depth: l.depth,
        name: l.name,
        meetcode: l.meetcode,
        unit: l.unit,
        quantity: l.quantity == null ? null : Number(l.quantity),
        unit_price: l.unit_price == null ? null : Number(l.unit_price),
        sourcing: l.sourcing,
        external_supplier: l.external_supplier,
        price_request_status: l.price_request_status,
        external_amount: l.external_amount == null ? null : Number(l.external_amount),
        external_document_id: l.external_document_id,
        external_document_name: l.request_documents?.file_name ?? null,
        component_id: l.component_id,
        article: l.supplier_articles
          ? { number: l.supplier_articles.article_number, description: l.supplier_articles.description, price: Number(l.supplier_articles.price), priceDate: l.supplier_articles.price_date }
          : null,
      }))
    : [];
  const calcComponents: CalcComponent[] = isCalc
    ? (comps ?? []).map((c) => {
        const cost = componentCost(c.id, catalog.components, catalog.laborRate);
        return { id: c.id, name: c.name, category: c.category, group: c.catalog_group, cost, sale: salePrice(cost, margins) };
      })
    : [];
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
          {isCalc ? (
            <Section
              id="componenten"
              step={editable ? 1 : undefined}
              title="Calculatie"
              hint={editable ? "Bepaal per lijn hoe ze geprijsd wordt: component, leveranciersartikel, vrije prijs of extern." : undefined}
            >
              <CalcTable quoteId={quote.id} lines={calcLines} editable={editable} components={calcComponents} margins={margins} />
            </Section>
          ) : (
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
                  {editable ? <QuantityInput quoteId={quote.id} lineId={l.id} quantity={Number(l.quantity ?? 0)} /> : <span className={styles.cell}>{Number(l.quantity ?? 0)} ×</span>}
                  <span className={`${styles.cell} ${styles.price}`}>{eur.format(Number(l.unit_price ?? 0))}</span>
                  <span className={`${styles.cell} ${styles.lineTotal}`}>{eur.format(lineTotal({ quantity: l.quantity ?? 0, unit_price: l.unit_price ?? 0 }))}</span>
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
          )}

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
            <div className={styles.row}><span>Subtotaal</span><span>{eur.format(totals.excl)}</span></div>
            <div className={styles.row}><span>Afronding</span><span>{signed(totals.rounding)}</span></div>
            <div className={styles.row}><span>Excl. btw</span><span>{eur.format(totals.exclRounded)}</span></div>
            <div className={styles.row}><span>BTW {Number(quote.vat_rate)}%</span><span>{eur.format(totals.vat)}</span></div>
            <div className={`${styles.row} ${styles.rowTotal}`}><span>Incl. btw</span><span>{eur.format(totals.incl)}</span></div>
          </div>

          <div className={styles.stepBlock}>
            <MarginsForm quoteId={quote.id} margins={margins} totals={{ cost: Math.round(calcTotals.cost * 100) / 100, sale: round2(totals.excl - calcTotals.freeSale), saleAll: totals.excl, freeLines: calcTotals.free, hours: calcTotals.hours }} editable={editable} />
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
