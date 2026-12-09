import type { ReactNode } from "react";
import styles from "./list-toolbar.module.css";

/** Search and filter row for list pages. The first child (the search field) grows; the count is announced politely. */
export function ListToolbar({ children, count, label = "Zoeken en filteren" }: { children: ReactNode; count?: ReactNode; label?: string }) {
  return (
    <div role="search" aria-label={label} className={styles.wrap}>
      <div className={styles.row}>{children}</div>
      {count != null && <p className={styles.count} aria-live="polite">{count}</p>}
    </div>
  );
}
