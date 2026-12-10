"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { Input } from "@/components/arc/input/input";
import ui from "@/components/ui/ui.module.css";
import { monthValue, type StatementKind } from "@/lib/progress";
import { createStatement } from "../actions";

const COPY: Record<StatementKind, string> = {
  meetstaat: "De regels komen uit de basisofferte. Hoeveelheden van eerdere staten tellen mee als vorige.",
  meerwerk: "De regels komen uit de goedgekeurde meerwerkoffertes. Hoeveelheden van eerdere staten tellen mee als vorige.",
};

export function NewStatementDialog({ projectId, kind }: { projectId: string; kind: StatementKind }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          // The clock is read on click, never during the first render.
          setPeriod(monthValue(new Date()));
          setError(undefined);
          setOpen(true);
        }}
      >
        <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Nieuwe vorderingsstaat
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Nieuwe vorderingsstaat" description={COPY[kind]}>
          <form
            className={ui.formStack}
            onSubmit={(e) => {
              e.preventDefault();
              setError(undefined);
              start(async () => {
                const r = await createStatement(projectId, kind, period);
                if (r.error || !r.id) return setError(r.error ?? "Vorderingsstaat aanmaken is mislukt.");
                setOpen(false);
                router.push(`/projecten/${projectId}/vorderingsstaten/${r.id}`);
              });
            }}
          >
            <Input label="Periode" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2026-03" required description="Kies de maand waarop deze staat slaat." />
            {error && <p role="alert" className={ui.error}>{error}</p>}
            <div className={ui.formActions}>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Annuleren</Button>
              <Button type="submit" loading={pending}>Aanmaken</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
