"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Select } from "@/components/arc/select/select";
import { ButtonLink } from "@/components/ui/button-link";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { eur } from "@/lib/money";
import { CATEGORY_LABEL, type Category } from "@/lib/pricing";
import { matchesQuery } from "@/lib/search";
import { DeleteButton } from "./delete-button";
import styles from "./components.module.css";

export type ComponentListAtom = {
  id: string;
  name: string;
  sku: string | null;
  category: Category;
  manufacturer: string | null;
  unit: string;
  quantity: number;
  unitCost: number;
  lineCost: number;
};
export type ComponentListRow = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  group: "appartementen" | "industrie" | null;
  cost: number;
  sale: number;
  hours: number;
  children: { name: string; quantity: number }[];
  atoms: ComponentListAtom[];
};

const ALL = "all";
const NONE = "none";
const GROUP_LABEL = { appartementen: "Appartementen", industrie: "Industrie" } as const;
const GROUP_OPTIONS = [
  { value: ALL, label: "Alle groepen" },
  { value: "appartementen", label: "Appartementen" },
  { value: "industrie", label: "Industrie" },
  { value: NONE, label: "Zonder groep" },
];
const qty = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 3 });

export function ComponentList({ rows }: { rows: ComponentListRow[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [group, setGroup] = useState(ALL);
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
        if (group === NONE ? r.group : group !== ALL && r.group !== group) return false;
        return matchesQuery(deferredQuery, [
          r.name, r.description, r.category,
          ...r.children.map((c) => c.name),
          ...r.atoms.flatMap((a) => [a.name, a.sku, a.manufacturer]),
        ]);
      }),
    [rows, activeCategory, group, deferredQuery],
  );

  function reset() {
    setQuery("");
    setCategory(ALL);
    setGroup(ALL);
  }

  return (
    <>
      <ListToolbar count={`${shown.length} van ${rows.length} componenten`}>
        <SearchField label="Zoek component" placeholder="Naam, categorie, atoom, fabrikant of artikelnummer" value={query} onValueChange={setQuery} />
        <Select label="Categorie" value={activeCategory} onValueChange={setCategory} options={options} />
        <Select label="Groep" value={group} onValueChange={setGroup} options={GROUP_OPTIONS} />
      </ListToolbar>

      {shown.length === 0 ? (
        <EmptyState
          title="Geen componenten gevonden"
          description="Pas je zoekopdracht, categorie of groep aan."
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
                  {c.group && <Badge size="sm" tone="info">{GROUP_LABEL[c.group]}</Badge>}
                </div>
                {c.description && <p className={styles.desc}>{c.description}</p>}
                {c.children.length > 0 && (
                  <p className={styles.desc}>
                    Bevat {c.children.length} {c.children.length === 1 ? "component" : "componenten"}: {c.children.map((ch) => `${qty.format(ch.quantity)}× ${ch.name}`).join(", ")}
                  </p>
                )}
              </div>
              <div className={styles.side}>
                <div className={styles.totalWrap}>
                  <span className={styles.total}>{eur.format(c.cost)}</span>
                  <span className={styles.totalLabel}>kostprijs{c.hours > 0 ? `, ${qty.format(c.hours)} u arbeid` : ""}</span>
                </div>
                <div className={styles.totalWrap}>
                  <span className={styles.total}>{eur.format(c.sale)}</span>
                  <span className={styles.totalLabel}>verkoopprijs</span>
                </div>
                <ButtonLink href={`/componenten/${c.id}`} variant="secondary" size="sm" aria-label={`${c.name} bewerken`}>
                  Bewerken
                </ButtonLink>
                <DeleteButton id={c.id} name={c.name} />
              </div>
            </div>

            {c.atoms.length > 0 && (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <colgroup><col /><col className={styles.colSku} /><col className={styles.colQty} /><col className={styles.colPrice} /></colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Atoom</th>
                      <th scope="col">Artikelnr.</th>
                      <th scope="col" className={styles.right}>Hoeveelheid</th>
                      <th scope="col" className={styles.right}>Kostprijs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.atoms.map((a) => (
                      <tr key={a.id}>
                        <td>
                          {a.name}
                          <span className={styles.sub}>{CATEGORY_LABEL[a.category]}{a.manufacturer ? `, ${a.manufacturer}` : ""}</span>
                        </td>
                        <td className={styles.sku}>{a.sku ?? ""}</td>
                        <td className={styles.right}>{qty.format(a.quantity)} {a.unit}</td>
                        <td className={styles.right}>{eur.format(a.lineCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))
      )}
    </>
  );
}
