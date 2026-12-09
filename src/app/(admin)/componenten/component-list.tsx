"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Select } from "@/components/arc/select/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { eur } from "@/lib/money";
import { matchesQuery } from "@/lib/search";
import { EditComponentDialog } from "./edit-component-dialog";
import { DeleteButton } from "./delete-button";
import styles from "./components.module.css";

export type ComponentListAtom = { id: string; name: string; sku: string | null; unitPrice: number; quantity: number };
export type ComponentListRow = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  total: number;
  atoms: ComponentListAtom[];
};

const ALL = "all";
const NONE = "none";

export function ComponentList({ rows }: { rows: ComponentListRow[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const deferredQuery = useDeferredValue(query);

  const options = useMemo(() => {
    const categories = [...new Set(rows.map((r) => r.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "nl"));
    const list = [{ value: ALL, label: "Alle categorieën" }, ...categories.map((c) => ({ value: c, label: c }))];
    if (rows.some((r) => !r.category)) list.push({ value: NONE, label: "Zonder categorie" });
    return list;
  }, [rows]);

  // A category that no longer exists (renamed or deleted) falls back to all, for good.
  const activeCategory = options.some((o) => o.value === category) ? category : ALL;
  if (activeCategory !== category) setCategory(ALL);

  const shown = useMemo(
    () =>
      rows.filter((r) => {
        if (activeCategory === NONE ? r.category : activeCategory !== ALL && r.category !== activeCategory) return false;
        return matchesQuery(deferredQuery, [r.name, r.description, r.category, ...r.atoms.flatMap((a) => [a.name, a.sku])]);
      }),
    [rows, activeCategory, deferredQuery],
  );

  function reset() {
    setQuery("");
    setCategory(ALL);
  }

  return (
    <>
      <ListToolbar count={`${shown.length} van ${rows.length} componenten`}>
        <SearchField label="Zoek component" placeholder="Naam, categorie, atoom of artikelnummer" value={query} onValueChange={setQuery} />
        <Select label="Categorie" value={activeCategory} onValueChange={setCategory} options={options} />
      </ListToolbar>

      {shown.length === 0 ? (
        <EmptyState
          title="Geen componenten gevonden"
          description="Pas je zoekopdracht of categorie aan."
          action={<Button variant="secondary" onClick={reset}>Filters wissen</Button>}
        />
      ) : (
        shown.map((c) => (
          <section key={c.id} className={styles.card} aria-labelledby={`c-${c.id}`}>
            <div className={styles.head}>
              <div>
                <div className={styles.titleRow}>
                  <h2 className={styles.name} id={`c-${c.id}`}>{c.name}</h2>
                  {c.category && <Badge size="sm">{c.category}</Badge>}
                </div>
                {c.description && <p className={styles.desc}>{c.description}</p>}
              </div>
              <div className={styles.side}>
                <div className={styles.totalWrap}>
                  <span className={styles.total}>{eur.format(c.total)}</span>
                  <span className={styles.totalLabel}>per component</span>
                </div>
                <EditComponentDialog
                  component={{
                    id: c.id,
                    name: c.name,
                    description: c.description,
                    category: c.category,
                    atoms: c.atoms.map((a) => ({
                      name: a.name,
                      sku: a.sku ?? "",
                      quantity: String(a.quantity),
                      price: String(a.unitPrice),
                    })),
                  }}
                />
                <DeleteButton id={c.id} name={c.name} />
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <colgroup><col /><col className={styles.colSku} /><col className={styles.colQty} /><col className={styles.colPrice} /></colgroup>
                <thead>
                  <tr>
                    <th scope="col">Atoom</th>
                    <th scope="col">Artikelnr.</th>
                    <th scope="col" className={styles.right}>Aantal</th>
                    <th scope="col" className={styles.right}>Prijs</th>
                  </tr>
                </thead>
                <tbody>
                  {c.atoms.map((a) => (
                    <tr key={a.id}>
                      <td>{a.name}</td>
                      <td className={styles.sku}>{a.sku ?? ""}</td>
                      <td className={styles.right}>{a.quantity}</td>
                      <td className={styles.right}>{eur.format(a.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </>
  );
}
