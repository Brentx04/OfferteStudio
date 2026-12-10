"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/arc/button/button";
import ui from "@/components/ui/ui.module.css";
import { createProjectFromQuote } from "./actions";

export function CreateProjectButton({ quoteId, label }: { quoteId: string; label: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "var(--space-1)" }}>
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await createProjectFromQuote(quoteId);
            if (r.error) return setError(r.error);
            setError(undefined);
            router.push(`/projecten/${r.id}`);
          })
        }
      >
        {label}
      </Button>
      {error && <span role="alert" className={ui.error}>{error}</span>}
    </div>
  );
}
