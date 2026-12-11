import { TriangleAlert } from "lucide-react";
import { eur } from "@/lib/money";
import { fmtQty, lineMath, parseQty, statementTotals, type ProgressValues } from "@/lib/progress";
import styles from "./statement-table.module.css";

export type TableLine = {
  id: string;
  position_code: string | null;
  description: string;
  unit: string | null;
  planned_qty: number;
  unit_price: number;
  previous_qty: number;
  current_qty: number;
};

type Props = {
  lines: TableLine[];
  /** Editable mode: the typed text per line id. Without it the table is read-only. */
  texts?: Record<string, string>;
  onText?: (id: string, text: string) => void;
  /** Show Vorig totaal and Cumul on wide screens. Print and the client page always show everything. */
  showAll?: boolean;
};

const eurFmt = (n: number) => eur.format(n);

/** The statement as the real vorderingsstaat shows it. No hooks, so server pages can render it read-only. */
export function StatementTable({ lines, texts, onText, showAll = true }: Props) {
  const editable = !!texts && !!onText;
  const values = (l: TableLine): ProgressValues => ({
    planned_qty: l.planned_qty,
    unit_price: l.unit_price,
    previous_qty: l.previous_qty,
    current_qty: editable ? (parseQty(texts[l.id] ?? "") ?? 0) : l.current_qty,
  });
  const totals = statementTotals(lines.map(values));

  return (
    <div className={styles.scroll} role="region" aria-label="Vorderingsstaat" tabIndex={0}>
      <table className={`${styles.table} ${showAll ? "" : styles.compact}`}>
        <thead>
          <tr>
            <th scope="col" className={styles.desc}>Omschrijving</th>
            <th scope="col" className={styles.num}>Voorzien</th>
            <th scope="col" className={styles.num}>Vorige</th>
            <th scope="col" className={styles.num}>Huidige</th>
            <th scope="col" className={styles.num}>Totaal</th>
            <th scope="col" className={styles.num}>Eenheidsprijs</th>
            <th scope="col" className={styles.num}>Voorzien totaal</th>
            <th scope="col" className={`${styles.num} ${styles.extra}`}>Vorig totaal</th>
            <th scope="col" className={styles.num}>Huidig totaal</th>
            <th scope="col" className={`${styles.num} ${styles.extra}`}>Cumul</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const v = values(l);
            const m = lineMath(v);
            const text = texts?.[l.id] ?? "";
            const bad = editable && text.trim() !== "" && parseQty(text) === null;
            return (
              <tr key={l.id} className={m.over ? styles.over : undefined}>
                <th scope="row" className={styles.desc}>
                  <span className={styles.descText}>
                    {l.position_code && <span className={styles.code}>{l.position_code}</span>}
                    {l.description}
                  </span>
                  {m.over && (
                    <span className={styles.warn}>
                      <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" /> Totaal is hoger dan voorzien
                    </span>
                  )}
                </th>
                <td className={styles.num} data-label="Voorzien">{fmtQty(l.planned_qty)}{l.unit ? ` ${l.unit}` : ""}</td>
                <td className={styles.num} data-label="Vorige">{fmtQty(l.previous_qty)}</td>
                <td className={`${styles.num} ${styles.current}`} data-label="Huidige">
                  {editable ? (
                    <input
                      className={styles.input}
                      inputMode="decimal"
                      autoComplete="off"
                      value={text}
                      aria-label={`Huidige hoeveelheid voor ${l.description}`}
                      aria-invalid={bad || undefined}
                      onChange={(e) => onText(l.id, e.target.value)}
                    />
                  ) : (
                    fmtQty(l.current_qty)
                  )}
                </td>
                <td className={styles.num} data-label="Totaal">{fmtQty(m.totalQty)}</td>
                <td className={`${styles.num} ${styles.secondary}`} data-label="Eenheidsprijs">{eurFmt(l.unit_price)}</td>
                <td className={`${styles.num} ${styles.secondary}`} data-label="Voorzien totaal">{eurFmt(m.plannedAmount)}</td>
                <td className={`${styles.num} ${styles.secondary} ${styles.extra}`} data-label="Vorig totaal">{eurFmt(m.previousAmount)}</td>
                <td className={styles.num} data-label="Huidig totaal">{eurFmt(m.currentAmount)}</td>
                <td className={`${styles.num} ${styles.secondary} ${styles.extra}`} data-label="Cumul">{eurFmt(m.cumulativeAmount)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={`${styles.desc} ${styles.totalHead}`}>Totaal</th>
            <td colSpan={5} className={styles.spacer} />
            <td className={styles.num} data-label="Voorzien totaal">{eurFmt(totals.planned)}</td>
            <td className={`${styles.num} ${styles.extra}`} data-label="Vorig totaal">{eurFmt(totals.previous)}</td>
            <td className={styles.num} data-label="Huidig totaal">{eurFmt(totals.current)}</td>
            <td className={`${styles.num} ${styles.extra}`} data-label="Cumul">{eurFmt(totals.cumulative)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
