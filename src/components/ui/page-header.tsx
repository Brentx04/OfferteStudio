import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import styles from "./ui.module.css";

/** Consistent page top: optional back link, one h1, short helper text, status badge and the primary action. */
export function PageHeader({
  title,
  description,
  action,
  badge,
  back,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  badge?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className={styles.header}>
      <div className={styles.headerText}>
        {back && (
          <Link href={back.href} className={styles.back}>
            <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{title}</h1>
          {badge}
        </div>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {action && <div className={styles.actions}>{action}</div>}
    </header>
  );
}
