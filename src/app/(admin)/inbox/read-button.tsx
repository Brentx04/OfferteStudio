"use client";

import { useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { markAllRead, markRead } from "./actions";

export function ReadButton({ id }: { id?: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant={id ? "ghost" : "secondary"}
      size="sm"
      loading={pending}
      onClick={() => start(async () => { if (id) await markRead(id); else await markAllRead(); })}
    >
      <Check size={14} strokeWidth={1.75} aria-hidden="true" /> {id ? "Markeer als gelezen" : "Alles als gelezen markeren"}
    </Button>
  );
}
