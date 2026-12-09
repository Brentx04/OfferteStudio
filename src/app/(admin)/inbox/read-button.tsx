"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import ui from "@/components/ui/ui.module.css";
import { markAllRead, markRequestRead, type ReadResult } from "./actions";

function useReadAction(run: () => Promise<ReadResult>) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const click = () => start(async () => { setError(null); const r = await run(); if (r.error) setError(r.error); });
  return { pending, error, click };
}

function ErrorText({ message }: { message: string | null }) {
  return message ? <span role="alert" className={ui.error}>{message}</span> : null;
}

// Marks everything in the inbox as read.
export function ReadButton() {
  const { pending, error, click } = useReadAction(markAllRead);
  return (
    <>
      <Button variant="secondary" size="sm" loading={pending} onClick={click}>
        <Check size={14} strokeWidth={1.75} aria-hidden="true" /> Alles als gelezen markeren
      </Button>
      <ErrorText message={error} />
    </>
  );
}

// Marks everything of one request as read.
export function GroupReadButton({ requestId }: { requestId: string }) {
  const { pending, error, click } = useReadAction(() => markRequestRead(requestId));
  return (
    <>
      <Button variant="ghost" size="sm" loading={pending} onClick={click}>
        <Check size={14} strokeWidth={1.75} aria-hidden="true" /> Markeer als gelezen
      </Button>
      <ErrorText message={error} />
    </>
  );
}
