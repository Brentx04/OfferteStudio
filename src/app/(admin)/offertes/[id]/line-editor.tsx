"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/arc/button/button";
import { Badge } from "@/components/arc/badge/badge";
import { Combobox } from "@/components/arc/combobox/combobox";
import { Drawer, DrawerContent, useDrawerItem } from "@/components/arc/drawer/drawer";
import { Input } from "@/components/arc/input/input";
import { MoneyInput } from "@/components/arc/money-input/money-input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Select } from "@/components/arc/select/select";
import { createClient } from "@/lib/supabase/client";
import { eur } from "@/lib/money";
import { CATEGORIES, CATEGORY_LABEL, costTotal, salePrice, type Cost, type Margins } from "@/lib/pricing";
import {
  createSupplierQuoteUpload,
  registerSupplierQuote,
  searchSupplierArticles,
  setLinePricing,
  type ArticleHit,
  type LinePricingInput,
} from "./calc-actions";
import styles from "./builder.module.css";

export type CalcLine = {
  id: string;
  line_type: string;
  position_code: string | null;
  depth: number;
  name: string;
  meetcode: string | null;
  unit: string | null;
  quantity: number | null;
  unit_price: number | null;
  sourcing: string;
  external_supplier: string | null;
  price_request_status: string | null;
  external_amount: number | null;
  external_document_id: string | null;
  external_document_name: string | null;
  component_id: string | null;
  article: { number: string; description: string; price: number; priceDate: string } | null;
};

export type CalcComponent = { id: string; name: string; category: string | null; group: string | null; cost: Cost; sale: number };

export const GROUP_LABEL: Record<string, string> = { appartementen: "Appartementen", industrie: "Industrie" };
const MODES = [
  { value: "component", label: "Component" },
  { value: "artikel", label: "Artikel" },
  { value: "vrij", label: "Vrije prijs" },
  { value: "extern", label: "Extern" },
];
const STATUS_OPTIONS = [
  { value: "te_vragen", label: "Nog te vragen" },
  { value: "gevraagd", label: "Gevraagd" },
  { value: "ontvangen", label: "Ontvangen" },
];
type Mode = "component" | "artikel" | "vrij" | "extern";

const initialMode = (l: CalcLine): Mode =>
  l.sourcing === "extern" ? "extern" : l.line_type === "leveranciersartikel" ? "artikel" : l.line_type === "vrije_prijs" ? "vrij" : "component";

export function LineEditor({
  quoteId,
  line,
  open,
  onOpenChange,
  components,
  margins,
}: {
  quoteId: string;
  line: CalcLine | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  components: CalcComponent[];
  margins: Margins;
}) {
  const shown = useDrawerItem(line);
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        title={shown ? `${shown.position_code ? `${shown.position_code} ` : ""}Prijs bepalen` : "Prijs bepalen"}
        description={shown?.name}
      >
        {shown && (
          <EditorBody key={shown.id} quoteId={quoteId} line={shown} components={components} margins={margins} onDone={() => onOpenChange(false)} />
        )}
      </DrawerContent>
    </Drawer>
  );
}

function CostRows({ cost, sale }: { cost: Cost; sale: number }) {
  return (
    <dl className={styles.costList}>
      {CATEGORIES.filter((k) => cost[k] > 0).map((k) => (
        <div key={k}>
          <dt>{CATEGORY_LABEL[k]}</dt>
          <dd>{eur.format(cost[k])}</dd>
        </div>
      ))}
      {cost.hours > 0 && (
        <div>
          <dt>Uren</dt>
          <dd>{cost.hours.toLocaleString("nl-BE")} u</dd>
        </div>
      )}
      <div>
        <dt>Kostprijs per eenheid</dt>
        <dd>{eur.format(costTotal(cost))}</dd>
      </div>
      <div className={styles.costSale}>
        <dt>Verkoopprijs per eenheid</dt>
        <dd>{eur.format(sale)}</dd>
      </div>
    </dl>
  );
}

function EditorBody({
  quoteId,
  line,
  components,
  margins,
  onDone,
}: {
  quoteId: string;
  line: CalcLine;
  components: CalcComponent[];
  margins: Margins;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode(line));
  const [componentId, setComponentId] = useState(line.component_id ?? "");
  const [article, setArticle] = useState<ArticleHit | null>(
    line.article ? { id: "", number: line.article.number, description: line.article.description, unit: line.unit ?? "", price: line.article.price, priceDate: line.article.priceDate, supplier: null } : null,
  );
  const [cursor, setCursor] = useState(0);
  const [articleChanged, setArticleChanged] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ q: string; hits: ArticleHit[] }>({ q: "", hits: [] });
  const [freeCents, setFreeCents] = useState<number | null>(line.line_type === "vrije_prijs" && line.sourcing !== "extern" && line.unit_price != null ? Math.round(line.unit_price * 100) : null);
  const [supplier, setSupplier] = useState(line.external_supplier ?? "");
  const [status, setStatus] = useState(line.price_request_status ?? "te_vragen");
  const [amountCents, setAmountCents] = useState<number | null>(line.external_amount != null ? Math.round(line.external_amount * 100) : null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  // Debounced article search. The state is derived: results only count while they match the query.
  const active = query.trim().length >= 2;
  useEffect(() => {
    if (!active) return;
    let current = true;
    const t = setTimeout(async () => {
      const res = await searchSupplierArticles(query);
      if (current) setResult({ q: query, hits: res });
    }, 250);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [query, active]);
  const searching = active && result.q !== query;
  const hits = active && result.q === query ? result.hits : [];

  const selected = components.find((c) => c.id === componentId);
  const options = components.map((c) => ({
    value: c.id,
    label: c.name,
    keywords: [c.category ?? "", c.group ? (GROUP_LABEL[c.group] ?? c.group) : ""].filter(Boolean),
  }));

  async function submit(input: LinePricingInput) {
    const res = await setLinePricing(quoteId, line.id, input);
    if (res.error) {
      setError(res.error);
      return;
    }
    onDone();
  }

  function save() {
    setError(undefined);
    start(async () => {
      if (mode === "component") {
        if (!componentId) return setError("Kies een component.");
        return submit({ mode: "component", componentId });
      }
      if (mode === "artikel") {
        if (!article) return setError("Kies een artikel.");
        if (!articleChanged && line.line_type === "leveranciersartikel") return onDone();
        return submit({ mode: "artikel", supplierArticleId: article.id });
      }
      if (mode === "vrij") {
        if (freeCents == null) return setError("Geef een prijs per eenheid in.");
        return submit({ mode: "vrij", unitPrice: freeCents / 100 });
      }
      let documentId = line.external_document_id;
      if (file) {
        const up = await createSupplierQuoteUpload(quoteId, file.name);
        if ("error" in up) return setError(up.error);
        const { error: upErr } = await createClient().storage.from("dossiers").uploadToSignedUrl(up.path, up.token, file);
        if (upErr) return setError("Het bestand kon niet geüpload worden.");
        const reg = await registerSupplierQuote(quoteId, { path: up.path, name: file.name, size: file.size, type: file.type });
        if ("error" in reg) return setError(reg.error);
        documentId = reg.id;
      }
      return submit({
        mode: "extern",
        supplier,
        status: status as "te_vragen" | "gevraagd" | "ontvangen",
        amount: amountCents == null ? null : amountCents / 100,
        documentId,
      });
    });
  }

  const articleSale = article ? salePrice({ materiaal: article.price, arbeid: 0, onderaanneming: 0, materieel: 0, hours: 0 }, margins) : 0;
  const hasPrice = line.line_type !== "open" || line.sourcing === "extern";

  return (
    <div className={styles.lineEditor}>
      <p className={styles.editorMeta}>
        {line.quantity != null ? `${line.quantity.toLocaleString("nl-BE")} ${line.unit ?? ""}`.trim() : "Pro memorie"}
        {line.meetcode ? ` (${line.meetcode})` : ""}
      </p>
      <SegmentedControl label="Prijsbron" options={MODES} value={mode} onValueChange={(v) => setMode(v as Mode)} fullWidth />

      {mode === "component" && (
        <div className={styles.editorStack}>
          <Combobox
            label="Component"
            placeholder="Zoek op naam, categorie of groep"
            emptyMessage="Geen component gevonden"
            options={options}
            value={componentId}
            onValueChange={setComponentId}
          />
          {selected && (
            <div className={styles.preview}>
              <div className={styles.previewHead}>
                <strong>{selected.name}</strong>
                {selected.group && <Badge size="sm" tone="info">{GROUP_LABEL[selected.group] ?? selected.group}</Badge>}
                {selected.category && <Badge size="sm">{selected.category}</Badge>}
              </div>
              <CostRows cost={selected.cost} sale={selected.sale} />
            </div>
          )}
        </div>
      )}

      {mode === "artikel" && (
        <div className={styles.editorStack}>
          <Input
            label="Zoek een leveranciersartikel"
            placeholder="Artikelnummer of omschrijving"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCursor(0); }}
            onKeyDown={(e) => {
              if (hits.length === 0) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => (e.key === "ArrowDown" ? Math.min(c + 1, hits.length - 1) : Math.max(c - 1, 0)));
              } else if (e.key === "Enter") {
                e.preventDefault();
                setArticle(hits[Math.min(cursor, hits.length - 1)]);
                setArticleChanged(true);
              }
            }}
          />
          <div aria-live="polite" className={styles.hitStatus}>
            {searching ? "Zoeken..." : query.trim().length >= 2 && hits.length === 0 ? "Geen artikels gevonden." : ""}
          </div>
          {hits.length > 0 && (
            <ul className={styles.hits}>
              {hits.map((h, i) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className={`${styles.hit} ${i === cursor ? styles.hitCursor : ""}`}
                    aria-pressed={article?.id === h.id}
                    onClick={() => {
                      setArticle(h);
                      setArticleChanged(true);
                    }}
                  >
                    <span className={styles.hitMain}>
                      <span className={styles.hitNumber}>{h.number}</span> {h.description}
                    </span>
                    <span className={styles.hitMeta}>
                      {eur.format(h.price)} per {h.unit || "eenheid"}, prijs van {new Date(h.priceDate).toLocaleDateString("nl-BE")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {article && (
            <div className={styles.preview}>
              <div className={styles.previewHead}>
                <strong>{article.number}</strong>
                <span>{article.description}</span>
              </div>
              <dl className={styles.costList}>
                <div><dt>Inkoopprijs</dt><dd>{eur.format(article.price)}</dd></div>
                <div><dt>Prijsdatum</dt><dd>{new Date(article.priceDate).toLocaleDateString("nl-BE")}</dd></div>
                <div className={styles.costSale}><dt>Verkoopprijs per eenheid</dt><dd>{eur.format(articleSale)}</dd></div>
              </dl>
            </div>
          )}
        </div>
      )}

      {mode === "vrij" && (
        <div className={styles.editorStack}>
          <MoneyInput label="Verkoopprijs per eenheid" currency="EUR" locale="nl-BE" value={freeCents} onValueChange={(v) => setFreeCents(v)} min={0} />
          <p className={styles.hint}>Een vrije prijs is al een verkoopprijs. Er komt geen marge bovenop.</p>
        </div>
      )}

      {mode === "extern" && (
        <div className={styles.editorStack}>
          <Input label="Onderaannemer of leverancier" value={supplier} onChange={(e) => setSupplier(e.target.value)} maxLength={200} />
          <Select label="Status prijsvraag" options={STATUS_OPTIONS} value={status} onValueChange={setStatus} />
          {status === "ontvangen" && (
            <MoneyInput label="Ontvangen bedrag voor de hele lijn" currency="EUR" locale="nl-BE" value={amountCents} onValueChange={(v) => setAmountCents(v)} min={0} />
          )}
          <Input
            label="Offerte als pdf"
            type="file"
            accept="application/pdf"
            description={line.external_document_name && !file ? `Gekoppeld: ${line.external_document_name}` : "Optioneel. Het bestand komt in het dossier van de aanvraag."}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className={styles.hint}>De marge voor onderaanneming komt bovenop het ontvangen bedrag.</p>
        </div>
      )}

      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.editorActions}>
        {hasPrice && (
          <Button variant="ghost" disabled={pending} onClick={() => { setError(undefined); start(() => submit({ mode: "open" })); }}>
            Leeg maken
          </Button>
        )}
        <Button loading={pending} onClick={save}>Opslaan</Button>
      </div>
    </div>
  );
}
