"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyPlus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { QuoteStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import styles from "./builder.module.css";
import { createNewVersion } from "./version-actions";

export type VersionRow = { id: string; version: number; number: string; status: string; amount: string; date: string };

export function NewVersionButton({ quoteId }: { quoteId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <div className={styles.linkBox}>
      <p className={styles.stepText}>
        Maak een aangepaste offerte op basis van deze. De prijzen volgen de huidige catalogus en marges. Deze versie blijft ongewijzigd.
      </p>
      <Button
        variant="secondary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const res = await createNewVersion(quoteId);
            if (res.ok) router.push(`/offertes/${res.id}`);
            else setError(res.error);
          })
        }
      >
        <CopyPlus size={16} strokeWidth={1.75} aria-hidden="true" /> Nieuwe versie maken
      </Button>
      {error && <p role="alert" className={ui.error}>{error}</p>}
    </div>
  );
}

export function VersionList({ rows, currentId }: { rows: VersionRow[]; currentId: string }) {
  return (
    <ul className={styles.versions}>
      {rows.map((r) => {
        const current = r.id === currentId;
        return (
          <li key={r.id} className={current ? styles.versionCurrent : undefined}>
            <Link href={`/offertes/${r.id}`} aria-current={current ? "page" : undefined} className={styles.versionLink}>
              <span className={styles.versionMain}>v{r.version} · {r.number}</span>
              <span className={styles.versionMeta}>
                <QuoteStatusBadge status={r.status} size="sm" />
                <span className={ui.num}>{r.amount}</span>
                <span>{r.date}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
