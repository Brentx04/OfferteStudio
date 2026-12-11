"use client";

import { useMemo, useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { Combobox } from "@/components/arc/combobox/combobox";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { eur, round2 } from "@/lib/money";
import { isFilled, type Margins } from "@/lib/pricing";
import { bulkAssignComponent } from "./calc-actions";
import { LineEditor, type CalcComponent, type CalcLine } from "./line-editor";
import styles from "./builder.module.css";

type Filter = "alle" | "leeg" | "ingevuld" | "extern";
const FILTERS = [
  { value: "alle", label: "Alle" },
  { value: "leeg", label: "Leeg" },
  { value: "ingevuld", label: "Ingevuld" },
  { value: "extern", label: "Extern" },
];

const isStructure = (l: CalcLine) => l.line_type === "titel" || l.line_type === "tekst";
// Pro memorie lines (no quantity) are not part of the count: there is nothing to price.
const isPM = (l: CalcLine) => !isStructure(l) && (l.meetcode?.toUpperCase() === "PM" || l.quantity == null);
const isFillable = (l: CalcLine) => !isStructure(l) && !isPM(l);
const filled = (l: CalcLine) => isFilled({ line_type: l.line_type, sourcing: l.sourcing, external_amount: l.external_amount });

const REQUEST_STATUS: Record<string, string> = { te_vragen: "Nog te vragen", gevraagd: "Gevraagd", ontvangen: "Ontvangen" };

export function CalcTable({
  quoteId,
  lines,
  editable,
  components,
  margins,
}: {
  quoteId: string;
  lines: CalcLine[];
  editable: boolean;
  components: CalcComponent[];
  margins: Margins;
}) {
  const [filter, setFilter] = useState<Filter>("alle");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkComponent, setBulkComponent] = useState("");
  const [bulkError, setBulkError] = useState<string>();
  const [pending, start] = useTransition();

  const fillable = useMemo(() => lines.filter(isFillable), [lines]);
  const empty = fillable.filter((l) => !filled(l)).length;
  const editing = lines.find((l) => l.id === editingId) ?? null;

  const visible = useMemo(() => {
    if (filter === "alle") return lines;
    return lines.filter((l) => {
      if (!isFillable(l)) return false;
      if (filter === "leeg") return !filled(l);
      if (filter === "ingevuld") return filled(l);
      return l.sourcing === "extern";
    });
  }, [lines, filter]);

  const selectable = visible.filter((l) => editable && isFillable(l) && !filled(l));
  const bulkOptions = components.map((c) => ({ value: c.id, label: c.name, keywords: [c.category ?? ""].filter(Boolean) }));

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const assign = () =>
    start(async () => {
      const res = await bulkAssignComponent(quoteId, [...selected], bulkComponent);
      setBulkError(res.error);
      if (res.ok) {
        setSelected(new Set());
        setBulkComponent("");
      }
    });

  return (
    <div className={styles.calc}>
      <div className={styles.calcHead}>
        <p className={styles.counter} role="status">
          <strong>{empty}</strong> van {fillable.length} lijnen nog leeg
        </p>
        <SegmentedControl label="Filter lijnen" options={FILTERS} value={filter} onValueChange={(v) => setFilter(v as Filter)} />
      </div>

      {editable && selected.size > 0 && (
        <div className={styles.bulk}>
          <span className={styles.bulkCount}>{selected.size} geselecteerd</span>
          <div className={styles.bulkPick}>
            <Combobox label="Component voor de selectie" options={bulkOptions} value={bulkComponent} onValueChange={setBulkComponent} placeholder="Kies een component" emptyMessage="Geen component gevonden" />
          </div>
          <Button disabled={!bulkComponent} loading={pending} onClick={assign}>Toewijzen</Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>Selectie wissen</Button>
          {bulkError && <span role="alert" className={styles.error}>{bulkError}</span>}
        </div>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className={styles.srOnly}>Calculatie van de offerte</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.colCheck}>
                {selectable.length > 0 ? (
                  <Checkbox
                    aria-label="Alle zichtbare lege lijnen selecteren"
                    checked={selectable.every((l) => selected.has(l.id))}
                    onCheckedChange={(on) => setSelected(on === true ? new Set(selectable.map((l) => l.id)) : new Set())}
                  />
                ) : null}
              </th>
              <th scope="col">Post</th>
              <th scope="col">Omschrijving</th>
              <th scope="col">Aard</th>
              <th scope="col" className={styles.num}>Aantal</th>
              <th scope="col">Status</th>
              <th scope="col" className={`${styles.num} ${styles.hideSm}`}>Eenheidsprijs</th>
              <th scope="col" className={styles.num}>Totaal</th>
              <th scope="col"><span className={styles.srOnly}>Acties</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr><td colSpan={9} className={styles.noLines}>Geen lijnen in dit filter.</td></tr>
            )}
            {visible.map((l) => {
              if (isStructure(l)) {
                return (
                  <tr key={l.id} className={`${styles.crow} ${l.line_type === "titel" ? styles.rowTitle : styles.rowText}`}>
                    <td className={styles.cCheck} />
                    <td className={`${styles.code} ${styles.cCode}`}>{l.position_code}</td>
                    <td colSpan={7} className={styles.cDesc} style={{ paddingLeft: `calc(var(--space-4) + ${l.depth} * var(--space-5))` }}>{l.name}</td>
                  </tr>
                );
              }
              const pm = isPM(l);
              const done = filled(l);
              const total = l.unit_price != null && l.quantity != null ? round2(l.unit_price * l.quantity) : null;
              return (
                <tr key={l.id} className={`${styles.crow} ${!pm && !done ? styles.rowEmpty : ""}`}>
                  <td className={`${styles.colCheck} ${styles.cCheck}`}>
                    {editable && !pm && !done && (
                      <Checkbox aria-label={`${l.name} selecteren`} checked={selected.has(l.id)} onCheckedChange={(on) => toggle(l.id, on === true)} />
                    )}
                  </td>
                  <td className={`${styles.code} ${styles.cCode}`}>{l.position_code}</td>
                  <td className={styles.cDesc} style={{ paddingLeft: `calc(var(--space-4) + ${l.depth} * var(--space-5))` }}>
                    <div className={styles.descCell}>
                      <span className={styles.descText}>
                        {l.name}
                        {l.sourcing === "extern" && (
                          <span className={styles.sub}>
                            {l.external_supplier ?? "Extern"}, {REQUEST_STATUS[l.price_request_status ?? ""] ?? "Nog te vragen"}
                          </span>
                        )}
                        {l.article && <span className={styles.sub}>{l.article.number}</span>}
                      </span>
                    </div>
                  </td>
                  <td className={styles.cAard}>{l.meetcode}</td>
                  <td className={`${styles.num} ${styles.cQty}`}>{l.quantity != null ? `${l.quantity.toLocaleString("nl-BE")} ${l.unit ?? ""}` : ""}</td>
                  <td className={styles.cStatus}>
                    {pm ? <Badge size="sm">Pro memorie</Badge> : done ? <Badge size="sm" tone="success">Ingevuld</Badge> : <Badge size="sm" tone="warning">Leeg</Badge>}
                  </td>
                  <td className={`${styles.num} ${styles.hideSm} ${styles.cPrice}`}>{l.unit_price != null && !pm ? eur.format(l.unit_price) : ""}</td>
                  <td className={`${styles.num} ${styles.strong} ${styles.cTotal}`}>{total != null && !pm ? eur.format(total) : ""}</td>
                  <td className={styles.cAct}>
                    {editable && !pm && (
                      <Button variant="ghost" size="sm" aria-label={`Prijs bepalen voor ${l.name}`} onClick={() => setEditingId(l.id)}>
                        <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <LineEditor
        quoteId={quoteId}
        line={editing}
        open={editing !== null}
        onOpenChange={(open) => { if (!open) setEditingId(null); }}
        components={components}
        margins={margins}
      />
    </div>
  );
}
