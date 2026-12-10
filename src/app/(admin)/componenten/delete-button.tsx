"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/arc/button/button";
import ui from "@/components/ui/ui.module.css";
import { deleteComponent } from "./actions";

// Two-step delete: the first click asks for confirmation, the second deletes.
// On the detail page `redirectTo` leads back to the list afterwards.
export function DeleteButton({ id, name, redirectTo }: { id: string; name: string; redirectTo?: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const router = useRouter();

  function remove() {
    start(async () => {
      const res = await deleteComponent(id);
      if (res.error) {
        setError(res.error);
        setConfirming(false);
        return;
      }
      if (redirectTo) router.push(redirectTo);
    });
  }

  if (!confirming) {
    return (
      <>
        <Button variant="ghost" size="sm" onClick={() => { setError(undefined); setConfirming(true); }} aria-label={`${name} verwijderen`}>
          Verwijderen
        </Button>
        {error && <p role="alert" className={ui.error}>{error}</p>}
      </>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "var(--space-2)" }} role="group" aria-label={`${name} verwijderen bevestigen`}>
      <Button variant="danger" size="sm" loading={pending} onClick={remove}>
        Ja, verwijder met atomen
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Annuleren
      </Button>
    </span>
  );
}
