"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Plus, Search, Trash2, Unlink } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Combobox } from "@/components/arc/combobox/combobox";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { Input } from "@/components/arc/input/input";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Select } from "@/components/arc/select/select";
import { Section } from "@/components/ui/section";
import ui from "@/components/ui/ui.module.css";
import { eur } from "@/lib/money";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  addCost,
  atomUnitCost,
  componentCost,
  costTotal,
  salePrice,
  type Category,
  type Cost,
  type Margins,
} from "@/lib/pricing";
import styles from "../components.module.css";
import { GROUP_OPTIONS } from "../new-component-dialog";
import { saveComponent, searchSupplierArticles, type ArticleHit, type GroupValue } from "./actions";

export type EditorArticle = {
  id: string;
  supplierId: string;
  supplierName: string;
  articleNumber: string;
  price: number;
  priceDate: string;
};
export type EditorAtom = {
  category: Category;
  name: string;
  sku: string;
  quantity: string;
  unit: string;
  price: string;
  manufacturer: string;
  article: EditorArticle | null;
};
export type EditorChild = { childId: string; quantity: string };
export type CatalogOption = { id: string; name: string; category: string | null; hasChildren: boolean; cost: Cost };

type AtomRow = EditorAtom & { key: number };
type ChildRow = EditorChild & { key: number };

type Props = {
  componentId: string;
  initial: { name: string; description: string; category: string; group: GroupValue | null };
  atoms: EditorAtom[];
  subcomponents: EditorChild[];
  options: CatalogOption[];
  /** This component is itself a subcomponent of another one, so it cannot contain components. */
  isChild: boolean;
  laborRate: number;
  margins: Margins;
};

const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));
const qtyFmt = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 3 });

let nextKey = 1;
const num = (s: string) => Number(s.trim().replace(",", "."));
const numOr0 = (s: string) => (s.trim() === "" || !Number.isFinite(num(s)) ? 0 : num(s));
const dateNl = (iso: string) => iso.split("-").reverse().join("/");

export function ComponentEditor({ componentId, initial, atoms: initialAtoms, subcomponents: initialChildren, options, isChild, laborRate, margins }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [category, setCategory] = useState(initial.category);
  const [group, setGroup] = useState<string>(initial.group ?? "none");
  const [atoms, setAtoms] = useState<AtomRow[]>(() => initialAtoms.map((a) => ({ ...a, key: nextKey++ })));
  const [kids, setKids] = useState<ChildRow[]>(() => initialChildren.map((c) => ({ ...c, key: nextKey++ })));
  const [pick, setPick] = useState("");
  const [pickQty, setPickQty] = useState("1");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<{ recalculated: number }>();

  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);

  // Live cost: the atoms as typed plus the subcomponents times their quantity.
  const cost = useMemo(() => {
    const own = componentCost(
      "self",
      new Map([[
        "self",
        {
          id: "self",
          children: [],
          atoms: atoms.map((a) => ({ category: a.category, quantity: numOr0(a.quantity), unit_price: numOr0(a.price), supplier_price: a.article?.price ?? null })),
        },
      ]]),
      laborRate,
    );
    return kids.reduce((sum, k) => {
      const child = byId.get(k.childId);
      return child ? addCost(sum, child.cost, numOr0(k.quantity)) : sum;
    }, own);
  }, [atoms, kids, byId, laborRate]);
  const sale = salePrice(cost, margins);

  const available = options
    .filter((o) => !o.hasChildren && !kids.some((k) => k.childId === o.id))
    .map((o) => ({ value: o.id, label: o.name, keywords: o.category ? [o.category] : [] }));

  function edit(fn: () => void) {
    setDone(undefined);
    setError(undefined);
    fn();
  }
  const patchAtom = (key: number, p: Partial<AtomRow>) => edit(() => setAtoms((l) => l.map((a) => (a.key === key ? { ...a, ...p } : a))));
  const patchKid = (key: number, p: Partial<ChildRow>) => edit(() => setKids((l) => l.map((k) => (k.key === key ? { ...k, ...p } : k))));

  function addAtom(category: Category) {
    edit(() =>
      setAtoms((l) => [
        ...l,
        category === "arbeid"
          ? { key: nextKey++, category, name: "Arbeid", sku: "", quantity: "1", unit: "u", price: "", manufacturer: "", article: null }
          : { key: nextKey++, category, name: "", sku: "", quantity: "1", unit: "st", price: "", manufacturer: "", article: null },
      ]),
    );
  }

  function addChild() {
    const q = num(pickQty);
    if (!pick) return;
    if (!Number.isFinite(q) || q <= 0) return setError("Geef een aantal groter dan 0 voor het subcomponent.");
    edit(() => {
      setKids((l) => [...l, { key: nextKey++, childId: pick, quantity: pickQty }]);
      setPick("");
      setPickQty("1");
    });
  }

  function applyArticle(key: number, hit: ArticleHit) {
    const a = atoms.find((x) => x.key === key);
    if (!a) return;
    patchAtom(key, {
      article: { id: hit.id, supplierId: hit.supplierId, supplierName: hit.supplierName, articleNumber: hit.articleNumber, price: hit.price, priceDate: hit.priceDate },
      sku: hit.articleNumber,
      unit: hit.unit,
      name: a.name.trim() ? a.name : hit.description,
      manufacturer: a.manufacturer.trim() ? a.manufacturer : (hit.manufacturer ?? ""),
      price: "",
    });
  }

  async function save() {
    setError(undefined);
    setDone(undefined);
    if (atoms.some((a) => !Number.isFinite(num(a.quantity)) || a.quantity.trim() === "") || atoms.some((a) => a.price.trim() !== "" && !Number.isFinite(num(a.price))))
      return setError("Controleer de hoeveelheden en prijzen: het zijn getallen, bijvoorbeeld 0,4 of 12,50.");
    if (kids.some((k) => !Number.isFinite(num(k.quantity)) || k.quantity.trim() === ""))
      return setError("Controleer de aantallen van de subcomponenten.");

    setPending(true);
    const res = await saveComponent(componentId, {
      name,
      description: description.trim() || null,
      category: category.trim() || null,
      group: group === "appartementen" || group === "industrie" ? group : null,
      atoms: atoms.map((a) => ({
        category: a.category,
        name: a.name,
        sku: a.sku.trim() || null,
        quantity: num(a.quantity),
        unit: a.unit,
        unitPrice: a.article ? 0 : numOr0(a.price),
        manufacturer: a.manufacturer.trim() || null,
        supplierArticleId: a.article?.id ?? null,
      })),
      children: kids.map((k) => ({ childId: k.childId, quantity: num(k.quantity) })),
    });
    setPending(false);
    if (res.error) return setError(res.error);
    setDone({ recalculated: res.recalculated ?? 0 });
    router.refresh();
  }

  return (
    <div className={styles.editor}>
      <section className={styles.summary} aria-label="Prijsopbouw">
        <dl className={styles.summaryGrid}>
          {CATEGORIES.map((c) => (
            <div key={c} className={styles.summaryItem}>
              <dt>
                {CATEGORY_LABEL[c]}
                <span className={styles.sub}>marge {qtyFmt.format(margins[c])}%</span>
              </dt>
              <dd>{eur.format(cost[c])}</dd>
            </div>
          ))}
          <div className={styles.summaryItem}>
            <dt>Arbeidsuren</dt>
            <dd>{qtyFmt.format(cost.hours)} u</dd>
          </div>
          <div className={`${styles.summaryItem} ${styles.summaryStrong}`}>
            <dt>Kostprijs</dt>
            <dd>{eur.format(costTotal(cost))}</dd>
          </div>
          <div className={`${styles.summaryItem} ${styles.summaryStrong}`}>
            <dt>Verkoopprijs</dt>
            <dd>{eur.format(sale)}</dd>
          </div>
        </dl>
        <p className={`${ui.muted} ${ui.small} ${styles.atomsHint}`}>
          Per stuk, met de standaardmarges uit de instellingen. Arbeid zonder eigen prijs rekent met het uurtarief van {eur.format(laborRate)}.
        </p>
      </section>

      <Section title="Gegevens">
        <div className={ui.formStack}>
          <div className={ui.formGrid}>
            <Input label="Naam" value={name} onChange={(e) => edit(() => setName(e.target.value))} required />
            <Input label="Categorie" value={category} onChange={(e) => edit(() => setCategory(e.target.value))} placeholder="Schakelmateriaal" />
          </div>
          <div className={ui.formGrid}>
            <Select label="Groep" value={group} onValueChange={(v) => edit(() => setGroup(v))} options={GROUP_OPTIONS} />
            <Input label="Omschrijving" value={description} onChange={(e) => edit(() => setDescription(e.target.value))} />
          </div>
        </div>
      </Section>

      <Section
        title="Atomen"
        hint="Elk atoom heeft een categorie en een kostprijs per eenheid. Bij arbeid is de hoeveelheid het aantal uren."
        action={
          <div className={styles.sectionActions}>
            <Button type="button" variant="secondary" size="sm" onClick={() => addAtom("arbeid")}>
              <Clock size={14} strokeWidth={1.75} aria-hidden="true" /> Arbeid toevoegen
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => addAtom("materiaal")}>
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Atoom toevoegen
            </Button>
          </div>
        }
      >
        {atoms.length === 0 ? (
          <p className={ui.emptyText}>Nog geen atomen. Voeg een atoom of arbeid toe, of werk met subcomponenten.</p>
        ) : (
          <div className={styles.atomList}>
            {atoms.map((a, i) => {
              const unitCost = atomUnitCost(
                { category: a.category, quantity: numOr0(a.quantity), unit_price: numOr0(a.price), supplier_price: a.article?.price ?? null },
                laborRate,
              );
              const isLabour = a.category === "arbeid";
              return (
                <div key={a.key} className={styles.atomBlock}>
                  <div className={styles.atomTop}>
                    <Select
                      label="Categorie"
                      value={a.category}
                      options={CATEGORY_OPTIONS}
                      onValueChange={(v) => patchAtom(a.key, { category: v as Category, unit: v === "arbeid" ? "u" : a.unit === "u" ? "st" : a.unit })}
                    />
                    <Input label={`Omschrijving atoom ${i + 1}`} value={a.name} onChange={(e) => patchAtom(a.key, { name: e.target.value })} placeholder="Dekplaatje" />
                  </div>
                  <div className={styles.atomNums}>
                    <Input label={isLabour ? "Uren" : "Hoeveelheid"} inputMode="decimal" value={a.quantity} onChange={(e) => patchAtom(a.key, { quantity: e.target.value })} />
                    <Input label="Eenheid" value={a.unit} onChange={(e) => patchAtom(a.key, { unit: e.target.value })} />
                    {a.article ? (
                      <div className={styles.fixedPrice}>
                        <span className={styles.fixedLabel}>Kostprijs per {a.unit}</span>
                        <span className={styles.fixedValue}>{eur.format(a.article.price)}</span>
                        <span className={styles.sub}>Prijs van {dateNl(a.article.priceDate)}</span>
                      </div>
                    ) : (
                      <Input
                        label={`Kostprijs per ${a.unit || "eenheid"} (€)`}
                        inputMode="decimal"
                        value={a.price}
                        onChange={(e) => patchAtom(a.key, { price: e.target.value })}
                        placeholder={isLabour ? qtyFmt.format(laborRate) : "0"}
                        description={isLabour && numOr0(a.price) === 0 ? `Uurtarief ${eur.format(laborRate)}` : undefined}
                      />
                    )}
                    <div className={styles.lineTotal}>
                      <span className={styles.fixedLabel}>Kostprijs regel</span>
                      <span className={styles.fixedValue}>{eur.format(unitCost * numOr0(a.quantity))}</span>
                    </div>
                  </div>
                  <div className={styles.atomSupplier}>
                    <Input label="Fabrikant" value={a.manufacturer} onChange={(e) => patchAtom(a.key, { manufacturer: e.target.value })} />
                    {a.article ? (
                      <div className={styles.linked}>
                        <span className={styles.fixedLabel}>Leverancier en artikelnummer</span>
                        <span className={styles.fixedValue}>{a.article.supplierName} {a.article.articleNumber}</span>
                      </div>
                    ) : (
                      <Input label="Artikelnummer" value={a.sku} onChange={(e) => patchAtom(a.key, { sku: e.target.value })} />
                    )}
                    <div className={styles.atomButtons}>
                      {a.article ? (
                        <Button type="button" variant="ghost" size="sm" onClick={() => patchAtom(a.key, { article: null })}>
                          <Unlink size={14} strokeWidth={1.75} aria-hidden="true" /> Ontkoppelen
                        </Button>
                      ) : (
                        <ArticlePicker onPick={(hit) => applyArticle(a.key, hit)} />
                      )}
                      <Button type="button" variant="ghost" size="sm" aria-label={`Atoom ${i + 1} verwijderen`} onClick={() => edit(() => setAtoms((l) => l.filter((x) => x.key !== a.key)))}>
                        <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" /> Verwijderen
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section
        title="Subcomponenten"
        hint="Andere componenten die in dit component zitten, met een aantal. Maximaal twee niveaus: een subcomponent kan zelf geen componenten bevatten."
      >
        {isChild ? (
          <p className={ui.emptyText}>
            Dit component is zelf een subcomponent van een ander component. Daarom kan het geen subcomponenten bevatten.
          </p>
        ) : (
          <div className={styles.kids}>
            {kids.map((k) => {
              const child = byId.get(k.childId);
              return (
                <div key={k.key} className={styles.kidRow}>
                  <div className={styles.kidName}>
                    <Link href={`/componenten/${k.childId}`}>{child?.name ?? "Onbekend component"}</Link>
                    {child && <span className={styles.sub}>{eur.format(costTotal(child.cost))} per stuk</span>}
                  </div>
                  <Input label="Aantal" inputMode="decimal" value={k.quantity} onChange={(e) => patchKid(k.key, { quantity: e.target.value })} />
                  <span className={styles.kidTotal}>{child ? eur.format(costTotal(child.cost) * numOr0(k.quantity)) : ""}</span>
                  <Button type="button" variant="ghost" size="sm" aria-label={`${child?.name ?? "Subcomponent"} verwijderen`} onClick={() => edit(() => setKids((l) => l.filter((x) => x.key !== k.key)))}>
                    <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>
              );
            })}
            <div className={styles.kidAdd}>
              <Combobox
                label="Component toevoegen"
                options={available}
                value={pick}
                onValueChange={setPick}
                placeholder="Zoek een component"
                emptyMessage="Geen component gevonden"
                description="Componenten die zelf subcomponenten bevatten staan niet in de lijst."
              />
              <Input label="Aantal" inputMode="decimal" value={pickQty} onChange={(e) => setPickQty(e.target.value)} />
              <Button type="button" variant="secondary" disabled={!pick} onClick={addChild}>
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Toevoegen
              </Button>
            </div>
          </div>
        )}
      </Section>

      <div className={styles.saveBar}>
        <div className={styles.saveText} role="status" aria-live="polite">
          {done && (
            <span>
              Opgeslagen.
              {done.recalculated > 0 && ` ${done.recalculated} ${done.recalculated === 1 ? "offerte" : "offertes"} in opmaak herberekend.`}
            </span>
          )}
          {error && <span role="alert" className={ui.error}>{error}</span>}
        </div>
        <Button type="button" loading={pending} onClick={save}>
          Component opslaan
        </Button>
      </div>
    </div>
  );
}

// Search dialog for supplier articles: by article number or description.
function ArticlePicker({ onPick }: { onPick: (hit: ArticleHit) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ArticleHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);

  function onQuery(value: string) {
    setQuery(value);
    clearTimeout(timer.current);
    const ticket = ++latest.current;
    if (value.trim().length < 2) {
      setHits([]);
      setSearched(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    timer.current = setTimeout(async () => {
      const res = await searchSupplierArticles(value);
      if (ticket !== latest.current) return; // a newer search replaced this one
      setHits(res);
      setSearched(true);
      setLoading(false);
    }, 250);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" size="sm">
          <Search size={14} strokeWidth={1.75} aria-hidden="true" /> Leveranciersartikel
        </Button>
      </DialogTrigger>
      <DialogContent title="Leveranciersartikel kiezen" description="De kostprijs van het atoom volgt dan de prijs van het artikel.">
        <div className={ui.formStack}>
          <SearchField label="Zoek artikel" placeholder="Artikelnummer of omschrijving" value={query} onValueChange={onQuery} />
          <div aria-live="polite" className={styles.hits}>
            {loading && <p className={`${ui.muted} ${ui.small}`}>Zoeken...</p>}
            {!loading && searched && hits.length === 0 && <p className={`${ui.muted} ${ui.small}`}>Geen artikels gevonden.</p>}
            {!loading && !searched && <p className={`${ui.muted} ${ui.small}`}>Typ minstens twee tekens.</p>}
            {!loading &&
              hits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={styles.hit}
                  onClick={() => {
                    onPick(h);
                    setOpen(false);
                    setQuery("");
                    setHits([]);
                    setSearched(false);
                  }}
                >
                  <span className={styles.hitMain}>
                    <span>{h.description}</span>
                    <span className={styles.sub}>{h.supplierName} {h.articleNumber}{h.manufacturer ? `, ${h.manufacturer}` : ""}</span>
                  </span>
                  <span className={styles.hitPrice}>
                    {eur.format(h.price)}
                    <span className={styles.sub}>per {h.unit}, {dateNl(h.priceDate)}</span>
                  </span>
                </button>
              ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
