"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { eur, round2 } from "@/lib/money";
import { CATEGORIES, CATEGORY_LABEL, roundQuoteTotal, type Margins } from "@/lib/pricing";
import { saveMargins } from "./calc-actions";
import styles from "./builder.module.css";

export type CalcTotals = { cost: number; sale: number; saleAll: number; freeLines: number; hours: number };

export function MarginsForm({ quoteId, margins, totals, editable }: { quoteId: string; margins: Margins; totals: CalcTotals; editable: boolean }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(CATEGORIES.map((k) => [k, String(margins[k]).replace(".", ",")])),
  );
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const gross = round2(totals.sale - totals.cost);
  const grossPct = totals.sale > 0 ? (gross / totals.sale) * 100 : 0;
  const rounded = roundQuoteTotal(totals.saleAll);
  const signed = (n: number) => (n < 0 ? `−${eur.format(Math.abs(n))}` : eur.format(n));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setSaved(false);
    const parsed = {} as Margins;
    for (const k of CATEGORIES) {
      const n = Number(values[k].replace(",", "."));
      if (values[k].trim() === "" || !Number.isFinite(n) || n < 0) return setError(`Geef bij ${CATEGORY_LABEL[k].toLowerCase()} een percentage van 0 of meer in.`);
      parsed[k] = n;
    }
    start(async () => {
      const res = await saveMargins(quoteId, parsed);
      setError(res.error);
      setSaved(!!res.ok);
    });
  };

  return (
    <div className={styles.marginBlock}>
      <h2 className={styles.totalsTitle}>Marges</h2>
      <form onSubmit={submit} className={styles.marginForm} noValidate>
        <div className={styles.marginGrid}>
          {CATEGORIES.map((k) => (
            <Input
              key={k}
              label={`${CATEGORY_LABEL[k]} (%)`}
              inputMode="decimal"
              value={values[k]}
              disabled={!editable}
              onChange={(e) => { setSaved(false); setValues((v) => ({ ...v, [k]: e.target.value })); }}
            />
          ))}
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {editable && (
          <Button type="submit" loading={pending}>
            {saved && !pending ? <Check size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
            {saved && !pending ? "Marges opgeslagen" : "Marges opslaan"}
          </Button>
        )}
      </form>
      <div className={styles.totals}>
        <div className={styles.row}><span>Kostprijs</span><span>{eur.format(totals.cost)}</span></div>
        <div className={styles.row}><span>Verkoopprijs</span><span>{eur.format(totals.saleAll)}</span></div>
        <div className={styles.row}><span>Brutomarge</span><span>{signed(gross)} ({grossPct.toFixed(1).replace(".", ",")}%)</span></div>
        {totals.freeLines > 0 && <p className={styles.hint}>Brutomarge excl. {totals.freeLines} {totals.freeLines === 1 ? "lijn" : "lijnen"} met vrije prijs.</p>}
        <div className={styles.row}><span>Uren arbeid</span><span>{totals.hours.toLocaleString("nl-BE", { maximumFractionDigits: 1 })} u</span></div>
        <div className={styles.row}><span>Afgerond totaal</span><span>{eur.format(rounded.total)}</span></div>
        <div className={styles.row}><span>Afrondingsverschil</span><span>{signed(rounded.rounding)}</span></div>
      </div>
    </div>
  );
}
