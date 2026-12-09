"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Select } from "@/components/arc/select/select";
import ui from "@/components/ui/ui.module.css";
import { PIPELINE } from "@/lib/pipeline";
import { moveRequests } from "../../pipeline/actions";
import styles from "./detail.module.css";

const options = PIPELINE.map((p) => ({ value: p.status, label: p.label }));

// Moves this request to another pipeline column without leaving the page.
export function StatusSelect({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: true } | { error: string }>();

  // The confirmation fades away on its own; a new change or unmount cancels the timer.
  useEffect(() => {
    if (!result || !("ok" in result)) return;
    const t = setTimeout(() => setResult(undefined), 3000);
    return () => clearTimeout(t);
  }, [result]);

  function change(value: string) {
    if (value === status) return;
    setResult(undefined);
    startTransition(async () => {
      const res = await moveRequests([id], value);
      if (res.error) {
        setResult({ error: res.error });
        return;
      }
      setResult({ ok: true });
      router.refresh();
    });
  }

  return (
    <div className={styles.status}>
      <Select label="Status" options={options} value={status} onValueChange={change} disabled={pending} />
      {result && "error" in result && <p role="alert" className={ui.error}>{result.error}</p>}
      {result && "ok" in result && <p role="status" className={ui.success}>Status bijgewerkt</p>}
    </div>
  );
}
