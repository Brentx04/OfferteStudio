import { Logo } from "@/components/brand/logo";
import { eur, inclVat, lineTotal, quoteTotalsRounded, round2, totalsFromExcl } from "@/lib/money";
import { INVOICE_EXTRA_END, PAGE, atomsText, isMeetstaat, paginate, titleLevel, type DocLine } from "@/lib/document";

// The document is paper: fixed light colours on purpose, so it looks the same
// in light mode, dark mode, on the client page and when printed.
const INK = "#16181d";
const MUTED = "#5f6673";
const RULE = "#e3e5ea";

export type DocCompany = {
  name: string; address: string | null; postal_code: string | null; city: string | null;
  vat_number: string | null; email: string | null; phone: string | null; accent_color: string;
  logo_url?: string | null;
};
export type DocClient = { name: string; email: string; address: string | null; vat_number: string | null } | null;

export type QuoteDocData = {
  number: string;
  date: string;
  validUntil: string | null;
  vatRate: number;
  title: string | null;
  intro: string | null;
  terms: string | null;
  footer: string | null;
  company: DocCompany;
  client: DocClient;
  lines: DocLine[];
  kind?: "quote" | "invoice";
  invoice?: { dueDate: string; reference: string; quoteNumber: string; percentage: number };
  /** Rounded excl. VAT total and rounding stored when the quote was sent. */
  snapshot?: { exclRounded: number; rounding: number } | null;
};

const dateFmt = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long", year: "numeric" });
const fmtDate = (d: string | null) => (d ? dateFmt.format(new Date(d)) : "");

/** Totals shown on the document: quotes use the rounded total (snapshot if present), invoices the plain sum. */
export function documentTotals(data: QuoteDocData) {
  if (data.kind === "invoice") {
    const excl = round2(data.lines.reduce((s, l) => s + lineTotal(l), 0));
    return { excl, rounding: 0, exclRounded: excl, vat: round2((excl * data.vatRate) / 100), incl: inclVat(excl, data.vatRate) };
  }
  if (data.snapshot) {
    const { exclRounded, rounding } = data.snapshot;
    return totalsFromExcl(round2(exclRounded - rounding), data.vatRate);
  }
  return quoteTotalsRounded(data.lines, data.vatRate);
}

const NUM = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 3 });
const TITLE_STYLE = [
  { size: "11.5pt", weight: 700, top: "4.5mm" },
  { size: "10pt", weight: 700, top: "3mm" },
  { size: "9.5pt", weight: 600, top: "2mm" },
];
const HEAD = { fontWeight: 500, textAlign: "right" as const };

function MeetstaatTable({ lines }: { lines: DocLine[] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums", tableLayout: "fixed", fontSize: "9pt" }}>
      <colgroup>
        <col style={{ width: "20mm" }} />
        <col />
        <col style={{ width: "11mm" }} />
        <col style={{ width: "15mm" }} />
        <col style={{ width: "11mm" }} />
        <col style={{ width: "22mm" }} />
        <col style={{ width: "24mm" }} />
      </colgroup>
      <thead>
        <tr style={{ color: MUTED, fontSize: "8.5pt", textAlign: "left" }}>
          <th style={{ fontWeight: 500, padding: "0 0 2mm" }}>Pos.</th>
          <th style={{ fontWeight: 500 }}>Omschrijving</th>
          <th style={{ fontWeight: 500 }}>Aard</th>
          <th style={HEAD}>Aantal</th>
          <th style={{ ...HEAD, textAlign: "left", paddingLeft: "2mm" }}>Eenh.</th>
          <th style={HEAD}>Prijs</th>
          <th style={HEAD}>Totaal</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          if (l.line_type === "titel") {
            const s = TITLE_STYLE[titleLevel(l)];
            return (
              <tr key={l.id} style={{ verticalAlign: "top" }}>
                <td colSpan={7} style={{ paddingTop: s.top, paddingBottom: "1.5mm", borderBottom: `1px solid ${RULE}`, fontSize: s.size, fontWeight: s.weight }}>
                  <span style={{ display: "inline-block", minWidth: "20mm", marginRight: "3mm", color: MUTED, fontVariantNumeric: "tabular-nums" }}>{l.position_code}</span>
                  {l.name}
                </td>
              </tr>
            );
          }
          const pad = { padding: "1.2mm 0" };
          const pos = <td style={{ ...pad, paddingRight: "2mm", color: MUTED, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{l.position_code}</td>;
          if (l.line_type === "tekst") {
            return (
              <tr key={l.id} style={{ borderTop: `1px solid ${RULE}`, verticalAlign: "top" }}>
                {pos}
                <td style={{ ...pad, paddingRight: "3mm", overflowWrap: "anywhere" }}>{l.name}</td>
                <td style={{ ...pad, color: MUTED }}>{l.meetcode}</td>
                <td colSpan={4} style={{ ...pad, textAlign: "right", color: MUTED }}>P.M.</td>
              </tr>
            );
          }
          const open = l.line_type === "open";
          const qty = l.quantity == null ? "" : NUM.format(Number(l.quantity));
          return (
            <tr key={l.id} style={{ borderTop: `1px solid ${RULE}`, verticalAlign: "top" }}>
              {pos}
              <td style={{ ...pad, paddingRight: "3mm", overflowWrap: "anywhere" }}>{l.name}</td>
              <td style={{ ...pad, color: MUTED }}>{l.meetcode}</td>
              <td style={{ ...pad, textAlign: "right" }}>{qty}</td>
              <td style={{ ...pad, paddingLeft: "2mm", color: MUTED }}>{l.unit}</td>
              <td style={{ ...pad, textAlign: "right" }}>{open || l.unit_price == null ? "–" : eur.format(Number(l.unit_price))}</td>
              <td style={{ ...pad, textAlign: "right", fontWeight: 600 }}>{open || l.unit_price == null ? "–" : eur.format(lineTotal(l))}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function QuoteDocument({ data }: { data: QuoteDocData }) {
  const { company: c, client } = data;
  const accent = c.accent_color;
  const isInvoice = data.kind === "invoice";
  const meet = !isInvoice && isMeetstaat(data.lines);
  const pages = paginate(data.lines, data.intro, data.terms, isInvoice ? INVOICE_EXTRA_END : 0);

  const { excl, rounding, exclRounded, vat, incl } = documentTotals(data);

  return (
    <div
      className="doc-pages"
      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24, padding: "8px 0" }}
    >
      {pages.map((p, i) => (
        <section
          key={i}
          className="doc-page"
          aria-label={`Pagina ${i + 1} van ${pages.length}`}
          style={{
            width: `${PAGE.width}mm`,
            height: `${PAGE.height}mm`,
            background: "#fff",
            color: INK,
            boxShadow: "0 1px 3px rgba(0,0,0,.12), 0 8px 24px rgba(0,0,0,.08)",
            padding: `${PAGE.padTop}mm ${PAGE.padX}mm ${PAGE.padBottom}mm`,
            display: "flex",
            flexDirection: "column",
            fontSize: "10pt",
            lineHeight: 1.4,
            overflow: "hidden",
            flex: "none",
          }}
        >
          {p.first ? (
            <FirstHeader data={data} accent={accent} client={client} />
          ) : (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "5mm", borderBottom: `1px solid ${RULE}`, marginBottom: "5mm" }}>
              <Logo size={26} ink={INK} accent={accent} name={c.name} logoUrl={c.logo_url} />
              <span style={{ color: MUTED }}>{data.number}</span>
            </div>
          )}

          {p.first && data.intro && (
            <p style={{ whiteSpace: "pre-wrap", marginBottom: "6mm" }}>{data.intro}</p>
          )}

          {p.lines.length > 0 && meet && <MeetstaatTable lines={p.lines} />}

          {p.lines.length > 0 && !meet && (
            <table style={{ width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr style={{ color: MUTED, fontSize: "8.5pt", textAlign: "left", textTransform: "none" }}>
                  <th style={{ fontWeight: 500, padding: "0 0 2mm" }}>Omschrijving</th>
                  <th style={{ fontWeight: 500, textAlign: "right", width: "16mm" }}>Aantal</th>
                  <th style={{ fontWeight: 500, textAlign: "right", width: "24mm" }}>Prijs</th>
                  <th style={{ fontWeight: 500, textAlign: "right", width: "26mm" }}>Totaal</th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l) => (
                  <tr key={l.id} style={{ borderTop: `1px solid ${RULE}`, verticalAlign: "top" }}>
                    <td style={{ padding: "2.5mm 4mm 2.5mm 0" }}>
                      <div style={{ fontWeight: 600 }}>{l.name}</div>
                      {(l.note ?? atomsText(l)) && <div style={{ color: MUTED, fontSize: "8.5pt" }}>{l.note ?? atomsText(l)}</div>}
                    </td>
                    <td style={{ textAlign: "right", paddingTop: "2.5mm" }}>{Number(l.quantity)}</td>
                    <td style={{ textAlign: "right", paddingTop: "2.5mm" }}>{eur.format(Number(l.unit_price))}</td>
                    <td style={{ textAlign: "right", paddingTop: "2.5mm", fontWeight: 600 }}>{eur.format(lineTotal(l))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {p.last && (
            <div style={{ marginTop: "6mm", fontVariantNumeric: "tabular-nums" }}>
              <div style={{ marginLeft: "auto", width: "78mm", borderTop: `1px solid ${RULE}`, paddingTop: "3mm", display: "grid", gap: "1.5mm" }}>
                {rounding !== 0 ? (
                  <>
                    <TotalRow label="Subtotaal excl. btw" value={eur.format(excl)} />
                    <TotalRow label="Afronding" value={eur.format(rounding)} />
                    <TotalRow label="Totaal excl. btw" value={eur.format(exclRounded)} />
                  </>
                ) : (
                  <TotalRow label="Totaal excl. btw" value={eur.format(excl)} />
                )}
                <TotalRow label={`BTW ${data.vatRate}%`} value={eur.format(vat)} />
                <div style={{ borderTop: `2px solid ${accent}`, marginTop: "1.5mm", paddingTop: "2mm" }}>
                  <TotalRow label={isInvoice ? "Te betalen incl. btw" : "Totaal incl. btw"} value={eur.format(incl)} strong />
                </div>
              </div>
              {isInvoice && data.invoice && (
                <div style={{ marginTop: "6mm", border: `1px solid ${RULE}`, borderLeft: `3px solid ${accent}`, padding: "3mm", display: "grid", gap: "1mm", fontSize: "9.5pt" }}>
                  <div>Vervaldatum: {fmtDate(data.invoice.dueDate)}</div>
                  <div>Gestructureerde mededeling: {data.invoice.reference}</div>
                  <div style={{ color: MUTED }}>Referentie: offerte {data.invoice.quoteNumber}</div>
                </div>
              )}
              {data.terms && (
                <div style={{ marginTop: "8mm" }}>
                  <div style={{ fontWeight: 600, marginBottom: "1.5mm" }}>{isInvoice ? "Betaling" : "Voorwaarden"}</div>
                  <p style={{ whiteSpace: "pre-wrap", color: MUTED, fontSize: "9pt" }}>{data.terms}</p>
                </div>
              )}
            </div>
          )}

          <footer
            style={{
              marginTop: "auto",
              paddingTop: "3mm",
              borderTop: `1px solid ${RULE}`,
              display: "flex",
              justifyContent: "space-between",
              gap: "8mm",
              color: MUTED,
              fontSize: "8pt",
            }}
          >
            <span>{data.footer || [c.name, c.vat_number && `BTW ${c.vat_number}`, c.email].filter(Boolean).join(" · ")}</span>
            <span>Pagina {i + 1} van {pages.length}</span>
          </footer>
        </section>
      ))}
    </div>
  );
}

function FirstHeader({ data, accent, client }: { data: QuoteDocData; accent: string; client: DocClient }) {
  const c = data.company;
  const isInvoice = data.kind === "invoice";
  return (
    <div style={{ marginBottom: "8mm" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10mm" }}>
        <Logo size={40} ink={INK} accent={accent} name={c.name} logoUrl={c.logo_url} />
        <div style={{ textAlign: "right", color: MUTED, fontSize: "8.5pt", lineHeight: 1.5 }}>
          <div style={{ color: INK, fontWeight: 600 }}>{c.name}</div>
          {c.address && <div>{c.address}</div>}
          {(c.postal_code || c.city) && <div>{[c.postal_code, c.city].filter(Boolean).join(" ")}</div>}
          {c.vat_number && <div>BTW {c.vat_number}</div>}
          {c.email && <div>{c.email}</div>}
          {c.phone && <div>{c.phone}</div>}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "10mm", marginTop: "12mm" }}>
        <div style={{ lineHeight: 1.5 }}>
          <div style={{ color: MUTED, fontSize: "8.5pt" }}>{isInvoice ? "Factuur voor" : "Offerte voor"}</div>
          <div style={{ fontWeight: 600 }}>{client?.name}</div>
          {client?.address && <div>{client.address}</div>}
          {client?.vat_number && <div>BTW {client.vat_number}</div>}
        </div>
        <div style={{ textAlign: "right", color: MUTED, fontSize: "9pt", lineHeight: 1.5 }}>
          <div>{isInvoice ? "Factuurdatum" : "Datum"}: {fmtDate(data.date)}</div>
          {isInvoice
            ? data.invoice && <div>Vervaldatum: {fmtDate(data.invoice.dueDate)}</div>
            : data.validUntil && <div>Geldig tot: {fmtDate(data.validUntil)}</div>}
        </div>
      </div>

      <h1 style={{ marginTop: "10mm", fontSize: "20pt", fontWeight: 500, lineHeight: 1.15 }}>
        {data.title || (isInvoice ? "Factuur" : "Offerte")} <span style={{ color: accent }}>{data.number}</span>
      </h1>
    </div>
  );
}

function TotalRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: strong ? 700 : 400, fontSize: strong ? "12pt" : undefined, color: strong ? INK : MUTED }}>
      <span>{label}</span>
      <span style={{ color: INK }}>{value}</span>
    </div>
  );
}
