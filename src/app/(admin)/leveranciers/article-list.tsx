"use client";

import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { InlineEdit } from "@/components/arc/inline-edit/inline-edit";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { formatDate } from "@/lib/format";
import { matchesQuery } from "@/lib/search";
import { parseDecimal } from "@/lib/suppliers/parse-price-list";
import styles from "./leveranciers.module.css";
import { ImportDialog } from "./import-dialog";
import { refreshPrices, updateArticlePrice } from "./actions";

export type ArticleView = {
  id: string;
  number: string;
  description: string;
  manufacturer: string | null;
  unit: string;
  price: number;
  priceDate: string;
  components: number;
};
export type SupplierView = { id: string; code: string; name: string; configured: boolean; remote: boolean; articles: ArticleView[] };

const offertes = (n: number) => `${n} ${n === 1 ? "offerte" : "offertes"} in opmaak herberekend`;
const SHOWN = 20;
const STEP = 50;
const priceText = (n: number) => `€ ${n.toLocaleString("nl-BE", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export function ArticleList({ suppliers }: { suppliers: SupplierView[] }) {
  const [supplierId, setSupplierId] = useState(suppliers[0]!.id);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(SHOWN);
  const [open, setOpen] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const deferredQuery = useDeferredValue(query);
  const { toast } = useToastStack();
  const supplier = suppliers.find((s) => s.id === supplierId) ?? suppliers[0]!;

  const shown = useMemo(
    () => supplier.articles.filter((a) => matchesQuery(deferredQuery, [a.number, a.description, a.manufacturer])),
    [supplier, deferredQuery],
  );

  async function savePrice(a: ArticleView, text: string) {
    const price = parseDecimal(text);
    const res = await updateArticlePrice(a.id, price);
    if (res.error) {
      toast({ type: "error", title: "Prijs niet opgeslagen", description: res.error });
      throw new Error(res.error);
    }
    toast({ type: "success", title: "Prijs opgeslagen", description: `${offertes(res.quotes ?? 0)}.` });
  }

  function refresh() {
    startRefresh(async () => {
      const res = await refreshPrices(supplier.id);
      if (res.error) toast({ type: "error", title: "Prijzen vernieuwen mislukt", description: res.error });
      else toast({ type: "success", title: "Prijzen vernieuwd", description: `${res.updated ?? 0} prijzen gewijzigd. ${offertes(res.quotes ?? 0)}.` });
    });
  }

  return (
    <>
      {suppliers.length > 1 && (
        <div className={styles.tabs}>
          <SegmentedControl
            label="Leverancier"
            value={supplier.id}
            onValueChange={(v) => { setSupplierId(v); setQuery(""); setLimit(SHOWN); }}
            options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
          />
        </div>
      )}

      <section className={styles.status} aria-label={`Status van ${supplier.name}`}>
        <div className={styles.statusText}>
          <h2 className={styles.statusTitle}>
            {supplier.name}
            {supplier.remote ? (
              supplier.configured
                ? <Badge tone="success" size="sm">Koppeling actief</Badge>
                : <Badge tone="warning" size="sm">Niet gekoppeld</Badge>
            ) : (
              <Badge size="sm">Import</Badge>
            )}
          </h2>
          <p className={styles.statusHint}>
            {supplier.remote
              ? supplier.configured
                ? "Prijzen kun je live vernieuwen via de webservice, of importeren uit een prijslijst."
                : "Zonder klantnummer, gebruikersnaam en koppelingspaswoord kan er niets opgehaald worden. Vraag ze aan via de accountmanager van Cebeo. Tot dan vul je de prijzen met een import."
              : "De prijzen komen uit geïmporteerde prijslijsten."}
          </p>
        </div>
        <div className={styles.statusActions}>
          <ImportDialog supplierId={supplier.id} supplierName={supplier.name} />
          {supplier.remote && (
            <div className={styles.refresh}>
              <Button variant="secondary" onClick={refresh} loading={refreshing} disabled={!supplier.configured} aria-describedby={supplier.configured ? undefined : "refresh-hint"}>
                <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" /> Prijzen vernieuwen via {supplier.name}
              </Button>
              {!supplier.configured && <span id="refresh-hint" className={styles.refreshHint}>Beschikbaar zodra de koppeling actief is</span>}
            </div>
          )}
        </div>
      </section>

      {supplier.articles.length === 0 ? (
        <EmptyState title="Nog geen artikels" description={`Importeer een prijslijst van ${supplier.name} om artikels en prijzen toe te voegen.`} action={<ImportDialog supplierId={supplier.id} supplierName={supplier.name} />} />
      ) : (
        <>
          <ListToolbar count={`${shown.length} van ${supplier.articles.length} artikels`}>
            <SearchField label="Zoek artikel" placeholder="Artikelnummer, omschrijving of fabrikant" value={query} onValueChange={(v) => { setQuery(v); setLimit(SHOWN); }} />
          </ListToolbar>

          {shown.length === 0 ? (
            <EmptyState title="Geen artikels gevonden" description="Pas je zoekopdracht aan." action={<Button variant="secondary" onClick={() => setQuery("")}>Zoekopdracht wissen</Button>} />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Artikelnummer</th>
                    <th scope="col">Omschrijving</th>
                    <th scope="col">Fabrikant</th>
                    <th scope="col">Eenheid</th>
                    <th scope="col" className={styles.right}>Prijs</th>
                    <th scope="col">Prijsdatum</th>
                    <th scope="col" className={styles.right}>Gebruikt in</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, limit).map((a) => (
                    <tr key={`${a.id}-${a.price}`} data-open={open === a.id ? "" : undefined}>
                      <td data-label="Artikelnummer" className={styles.first}>
                        <span className={styles.number}>{a.number}</span>
                        <button type="button" className={styles.toggle} aria-expanded={open === a.id} aria-label={`Details van ${a.number}`} onClick={() => setOpen(open === a.id ? null : a.id)}>
                          <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </td>
                      <td data-label="Omschrijving">{a.description}</td>
                      <td data-label="Fabrikant" className={styles.extra}>{a.manufacturer ?? ""}</td>
                      <td data-label="Eenheid" className={styles.extra}>{a.unit}</td>
                      <td data-label="Prijs" className={`${styles.right} ${styles.nowrap} ${styles.priceCell}`}>
                        <div className={styles.priceEdit}>
                        <InlineEdit
                          variant="body"
                          label={`Prijs van ${a.number}`}
                          value={priceText(a.price)}
                          validate={(t) => { const n = parseDecimal(t); return Number.isFinite(n) && n >= 0 ? null : "Geef een prijs van 0 of meer."; }}
                          onSave={(t) => savePrice(a, t)}
                        />
                        </div>
                      </td>
                      <td data-label="Prijsdatum" className={`${styles.nowrap} ${styles.extra}`}>{formatDate(a.priceDate)}</td>
                      <td data-label="Gebruikt in" className={`${styles.right} ${styles.extra}`}>{a.components === 1 ? "1 component" : `${a.components} componenten`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {shown.length > limit && (
            <div className={styles.more}>
              <Button variant="secondary" onClick={() => setLimit((l) => l + STEP)}>Toon meer ({shown.length - limit} resterend)</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
