"use client";

import { useEffect, useState, useTransition } from "react";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import ui from "@/components/ui/ui.module.css";
import { WORK_TYPES, parseWorkTypes } from "@/lib/work-types";
import { updateWorkTypes } from "../actions";
import styles from "./detail.module.css";

// Checkbox group that saves every change right away.
export function WorkTypesEditor({ id, initial }: { id: string; initial: string[] }) {
  const [types, setTypes] = useState<string[]>(initial);
  const [, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: true } | { error: string }>();

  // The confirmation fades away on its own; a new change or unmount cancels the timer.
  useEffect(() => {
    if (!result || !("ok" in result)) return;
    const t = setTimeout(() => setResult(undefined), 3000);
    return () => clearTimeout(t);
  }, [result]);

  function toggle(value: string, checked: boolean) {
    const previous = types;
    const next = parseWorkTypes(checked ? [...types, value] : types.filter((t) => t !== value));
    setTypes(next);
    setResult(undefined);
    startTransition(async () => {
      const res = await updateWorkTypes(id, next);
      if (res.error) {
        setTypes(previous);
        setResult({ error: res.error });
        return;
      }
      setResult({ ok: true });
    });
  }

  return (
    <fieldset className={styles.types}>
      <legend className={styles.typesLegend}>Soort werk</legend>
      <div className={styles.typesGrid}>
        {WORK_TYPES.map((t) => (
          <Checkbox key={t.value} label={t.label} checked={types.includes(t.value)} onCheckedChange={(v) => toggle(t.value, v === true)} />
        ))}
      </div>
      {result && "error" in result && <p role="alert" className={ui.error}>{result.error}</p>}
      {result && "ok" in result && <p role="status" className={ui.success}>Opgeslagen</p>}
    </fieldset>
  );
}
