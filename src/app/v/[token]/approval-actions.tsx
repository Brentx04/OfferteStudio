"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Info } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { Textarea } from "@/components/arc/textarea/textarea";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import styles from "@/app/q/[token]/client.module.css";
import { approveStatement, rejectStatement } from "./actions";

type Status = "ingediend" | "goedgekeurd" | "afgekeurd";

export function ApprovalActions({ token, status }: { token: string; status: Status }) {
  const router = useRouter();
  const { toast } = useToastStack();
  const [dialog, setDialog] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [pending, start] = useTransition();

  function run(who: "approve" | "reject", fn: () => Promise<{ ok?: true; error?: string }>, title: string) {
    setError(undefined);
    setBusy(who);
    start(async () => {
      const r = await fn();
      setBusy(null);
      if (r.error) return setError(r.error);
      setDialog(false);
      toast({ type: "success", title });
      router.refresh();
    });
  }

  if (status !== "ingediend") {
    const good = status === "goedgekeurd";
    return (
      <div className={styles.actions}>
        <p role="status" className={good ? ui.success : styles.hint} style={{ alignItems: "flex-start" }}>
          {good ? <Check size={16} strokeWidth={1.75} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} /> : <Info size={16} strokeWidth={1.75} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />}
          <span>{good ? "U hebt deze vorderingsstaat goedgekeurd. Bedankt." : "U hebt deze vorderingsstaat afgekeurd. We passen ze aan en bezorgen u een nieuwe versie."}</span>
        </p>
      </div>
    );
  }

  return (
    <>
      <div className={styles.actions}>
        <div className={styles.choices}>
          <div className={styles.choice}>
            <Button loading={busy === "approve"} disabled={pending} onClick={() => run("approve", () => approveStatement(token), "Vorderingsstaat goedgekeurd")}>
              Goedkeuren
            </Button>
            <p className={styles.hint}>Akkoord met de uitgevoerde hoeveelheden? Dan kunnen wij de periode factureren.</p>
          </div>
          <Button variant="ghost" disabled={pending} onClick={() => { setError(undefined); setDialog(true); }}>
            Afkeuren met opmerking
          </Button>
        </div>
        {error && !dialog && <p role="alert" className={styles.error}>{error}</p>}
      </div>

      <Dialog open={dialog} onOpenChange={setDialog}>
        <DialogContent title="Afkeuren met opmerking" description="Laat ons weten wat er niet klopt. We passen de vorderingsstaat aan en bezorgen u een nieuwe versie.">
          <form
            className={ui.formStack}
            onSubmit={(e) => { e.preventDefault(); run("reject", () => rejectStatement(token, note), "Vorderingsstaat afgekeurd"); }}
          >
            <Textarea label="Uw opmerking" value={note} onChange={(e) => setNote(e.target.value)} required />
            {error && <p role="alert" className={ui.error}>{error}</p>}
            <div className={ui.formActions}>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setDialog(false)}>Annuleren</Button>
              <Button type="submit" loading={busy === "reject"} disabled={pending}>Afkeuren</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
