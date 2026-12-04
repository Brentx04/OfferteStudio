"use client";

import { useTransition } from "react";
import { Button } from "@/components/arc/button/button";
import { markAllRead, markRead } from "./actions";

export function ReadButton({ id }: { id?: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" loading={pending} onClick={() => start(async () => { id ? await markRead(id) : await markAllRead(); })}>
      {id ? "Gelezen" : "Alles als gelezen markeren"}
    </Button>
  );
}
