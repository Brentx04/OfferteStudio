"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/arc/button/button";
import { deleteComponent } from "./actions";

// Two-step delete: the first click asks for confirmation, the second deletes.
export function DeleteButton({ id, name }: { id: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  if (!confirming) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} aria-label={`${name} verwijderen`}>
        Verwijderen
      </Button>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "var(--space-2)" }} role="group" aria-label={`${name} verwijderen bevestigen`}>
      <Button variant="danger" size="sm" loading={pending} onClick={() => start(async () => { await deleteComponent(id); })}>
        Ja, verwijder met atomen
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Annuleren
      </Button>
    </span>
  );
}
