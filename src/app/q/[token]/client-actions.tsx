"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/arc/button/button";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { approveQuote, askQuestion, rejectQuote } from "./actions";

type Done = "approved" | "question" | "rejected" | "revision" | null;

const doneText: Record<Exclude<Done, null>, string> = {
  approved: "Bedankt voor uw goedkeuring. U ontvangt het voorschot (10%) per e-mail.",
  question: "Uw vraag is verstuurd. We antwoorden zo snel mogelijk.",
  rejected: "Uw weigering is genomen. Bedankt om ons te laten weten.",
  revision: "Uw aanvraag is ontvangen. U krijgt een bevestiging per e-mail en we nemen contact met u op.",
};

export function ClientActions({ token, status }: { token: string; status: string }) {
  const [done, setDone] = useState<Done>(null);
  const [dialog, setDialog] = useState<"question" | "reject" | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const open = status === "sent" && !done;
  const settled =
    done ? doneText[done] :
    status === "approved" ? "Deze offerte is goedgekeurd." :
    status === "rejected" ? "Deze offerte is geweigerd." :
    status === "revision_requested" ? "U vroeg een aangepaste offerte aan. We nemen contact met u op." :
    status !== "sent" ? "Deze offerte is nog niet beschikbaar." : null;

  function run(fn: () => Promise<{ ok?: true; error?: string }>, next: Done) {
    setError(undefined);
    start(async () => {
      const res = await fn();
      if (res.error) return setError(res.error);
      setDialog(null);
      setText("");
      setDone(next);
    });
  }

  if (!open) {
    return <p role="status" style={{ color: "var(--text-secondary)" }}>{settled}</p>;
  }

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Button loading={pending && dialog === null} onClick={() => run(() => approveQuote(token), "approved")}>
          Offerte goedkeuren
        </Button>
        <Button variant="secondary" onClick={() => { setError(undefined); setDialog("question"); }}>
          Ik heb een vraag
        </Button>
        <Button variant="ghost" onClick={() => { setError(undefined); setDialog("reject"); }}>
          Offerte weigeren
        </Button>
        {error && dialog === null && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
      </div>

      <Dialog open={dialog === "question"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent title="Ik heb een vraag" description="Je vraag komt rechtstreeks bij ons binnen.">
          <form
            onSubmit={(e) => { e.preventDefault(); run(() => askQuestion(token, text), "question"); }}
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            <Textarea label="Je vraag" value={text} onChange={(e) => setText(e.target.value)} required />
            {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button type="button" variant="ghost" onClick={() => setDialog(null)}>Annuleren</Button>
              <Button type="submit" loading={pending}>Verzenden</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "reject"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent title="Offerte weigeren" description="Een reden opgeven is niet verplicht, maar helpt ons verder.">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Textarea label="Reden (optioneel)" value={text} onChange={(e) => setText(e.target.value)} />
            {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              <Button type="button" variant="ghost" onClick={() => setDialog(null)}>Terug</Button>
              <Button type="button" variant="secondary" loading={pending} onClick={() => run(() => rejectQuote(token, text, "revision"), "revision")}>
                Aangepaste offerte aanvragen
              </Button>
              <Button type="button" variant="danger" loading={pending} onClick={() => run(() => rejectQuote(token, text, "confirm"), "rejected")}>
                Weigering bevestigen
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
