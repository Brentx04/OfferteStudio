"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Info } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { ButtonLink } from "@/components/ui/button-link";
import ui from "@/components/ui/ui.module.css";
import { approveQuote, askQuestion, rejectQuote } from "./actions";
import styles from "./client.module.css";

type Done = "approved" | "question" | "rejected" | "revision" | null;

const doneText: Record<Exclude<Done, null>, string> = {
  approved: "Bedankt voor uw goedkeuring. Uw voorschotfactuur staat klaar.",
  question: "Uw vraag is verstuurd. We antwoorden zo snel mogelijk.",
  rejected: "Uw weigering is genomen. Bedankt om ons te laten weten.",
  revision: "Uw aanvraag is ontvangen. U krijgt een bevestiging per e-mail en we nemen contact met u op.",
};

const toastTitle: Record<Exclude<Done, null>, string> = {
  approved: "Offerte goedgekeurd",
  question: "Vraag verstuurd",
  rejected: "Offerte geweigerd",
  revision: "Aanvraag verstuurd",
};

const INVOICE_PENDING = "Uw factuur wordt opgemaakt. U ontvangt ze per e-mail.";

export function ClientActions({ token, status, invoiceHref }: { token: string; status: string; invoiceHref?: string }) {
  const router = useRouter();
  const [done, setDone] = useState<Done>(null);
  const [dialog, setDialog] = useState<"question" | "reject" | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"approve" | "question" | "revision" | "reject" | null>(null);
  const { toast } = useToastStack();

  // A question leaves the quote open: the client can still approve or refuse afterwards.
  const open = status === "sent" && (!done || done === "question");
  const approved = done === "approved" || status === "approved";
  const settled =
    approved ? (invoiceHref ? doneText.approved : INVOICE_PENDING) :
    done ? doneText[done] :
    status === "approved" ? "Deze offerte is goedgekeurd." :
    status === "rejected" ? "Deze offerte is geweigerd." :
    status === "revision_requested" ? "U vroeg een aangepaste offerte aan. We nemen contact met u op." :
    status !== "sent" ? "Deze offerte is nog niet beschikbaar." : null;
  const good = done ? done !== "rejected" : status === "approved" || status === "revision_requested";

  function run(fn: () => Promise<{ ok?: true; error?: string }>, next: Done, who: NonNullable<typeof busy>) {
    setError(undefined);
    setBusy(who);
    start(async () => {
      const res = await fn();
      setBusy(null);
      if (res.error) return setError(res.error);
      setDialog(null);
      setText("");
      setDone(next);
      if (next === "approved") router.refresh();
      toast({ type: "success", title: toastTitle[next!], description: doneText[next!] });
    });
  }

  if (!open) {
    return (
      <div className={styles.actions}>
        <p role="status" className={good ? ui.success : styles.hint} style={{ alignItems: "flex-start" }}>
          {good ? <Check size={16} strokeWidth={1.75} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} /> : <Info size={16} strokeWidth={1.75} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />}
          <span>{settled}</span>
        </p>
        {invoiceHref && approved && <ButtonLink href={invoiceHref}>Factuur bekijken</ButtonLink>}
      </div>
    );
  }

  return (
    <>
      <div className={styles.actions}>
        {done === "question" && (
          <p role="status" className={ui.success} style={{ alignItems: "flex-start" }}>
            <Check size={16} strokeWidth={1.75} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
            <span>{doneText.question}</span>
          </p>
        )}
        <div className={styles.choices}>
          <div className={styles.choice}>
            <Button loading={busy === "approve"} disabled={pending} onClick={() => run(() => approveQuote(token), "approved", "approve")}>
              Offerte goedkeuren
            </Button>
            <p className={styles.hint}>Akkoord? Dan sturen we u een voorschotfactuur per e-mail.</p>
          </div>
          <Button variant="secondary" disabled={pending} onClick={() => { setError(undefined); setDialog("question"); }}>
            Ik heb een vraag
          </Button>
          <Button variant="ghost" disabled={pending} onClick={() => { setError(undefined); setDialog("reject"); }}>
            Offerte weigeren
          </Button>
        </div>
        {error && dialog === null && <p role="alert" className={styles.error}>{error}</p>}
      </div>

      <Dialog open={dialog === "question"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent title="Ik heb een vraag" description="Uw vraag komt rechtstreeks bij ons binnen. We antwoorden per e-mail.">
          <form
            onSubmit={(e) => { e.preventDefault(); run(() => askQuestion(token, text), "question", "question"); }}
            className={ui.formStack}
          >
            <Textarea label="Uw vraag" value={text} onChange={(e) => setText(e.target.value)} required />
            {error && <p role="alert" className={ui.error}>{error}</p>}
            <div className={ui.formActions}>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setDialog(null)}>Annuleren</Button>
              <Button type="submit" loading={busy === "question"} disabled={pending}>Vraag versturen</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "reject"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent title="Offerte weigeren" description="Een reden opgeven is niet verplicht, maar helpt ons verder.">
          <div className={ui.formStack}>
            <Textarea label="Reden (optioneel)" value={text} onChange={(e) => setText(e.target.value)} />
            <p className={`${ui.muted} ${ui.small}`} style={{ margin: 0 }}>
              Wilt u de offerte liever laten aanpassen? Kies dan een aangepaste offerte. We nemen contact met u op.
            </p>
            {error && <p role="alert" className={ui.error}>{error}</p>}
            <div className={ui.formActions}>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setDialog(null)}>Terug</Button>
              <Button type="button" variant="secondary" loading={busy === "revision"} disabled={pending} onClick={() => run(() => rejectQuote(token, text, "revision"), "revision", "revision")}>
                Aangepaste offerte aanvragen
              </Button>
              <Button type="button" variant="danger" loading={busy === "reject"} disabled={pending} onClick={() => run(() => rejectQuote(token, text, "confirm"), "rejected", "reject")}>
                Weigering bevestigen
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
