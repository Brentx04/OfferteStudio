"use client";

import { useState, useTransition, type KeyboardEvent } from "react";
import { Button } from "@/components/arc/button/button";
import { Select } from "@/components/arc/select/select";
import { PIPELINE, type PipelineStatus } from "@/lib/pipeline";
import styles from "./bulk-move-bar.module.css";

type Props = {
  count: number;
  onClear: () => void;
  onMove: (status: PipelineStatus) => Promise<{ error?: string }>;
};

const options = PIPELINE.map((p) => ({ value: p.status, label: p.label }));

// Sticky action bar for a selection of requests: move them all to one pipeline column.
export function BulkMoveBar({ count, onClear, onMove }: Props) {
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  // Forget the last error once the selection is gone, so it never shows up stale on the next one.
  if (count === 0) {
    if (error) setError(undefined);
    return null;
  }

  function move() {
    if (!target) return;
    setError(undefined);
    startTransition(async () => {
      const res = await onMove(target as PipelineStatus);
      if (res.error) setError(res.error);
      else setTarget("");
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    // Esc closes an open select first; only a closed control passes it on to clear the selection.
    if (e.key === "Escape" && !e.defaultPrevented && !pending && e.currentTarget.contains(e.target as Node)) {
      e.stopPropagation();
      onClear();
    }
  }

  return (
    <div role="region" aria-label="Bulkacties" className={styles.bar} onKeyDown={onKeyDown}>
      <p className={styles.count} aria-live="polite">{count} geselecteerd</p>
      <div className={styles.select}>
        <Select label="Verplaats naar" placeholder="Kies een kolom" options={options} value={target} onValueChange={setTarget} disabled={pending} />
      </div>
      <div className={styles.actions}>
        <Button onClick={move} disabled={!target} loading={pending}>Verplaatsen</Button>
        <Button variant="ghost" onClick={onClear} disabled={pending}>Selectie wissen</Button>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}
