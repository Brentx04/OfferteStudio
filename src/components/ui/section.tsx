import styles from "./ui.module.css";

/** A page section: heading with optional step number, helper text and action, then the content. */
export function Section({
  title,
  hint,
  step,
  action,
  children,
  id,
}: {
  title: string;
  hint?: string;
  step?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section className={styles.section} aria-labelledby={headingId} id={id}>
      <div className={styles.sectionHead}>
        <div>
          <h2 className={styles.sectionTitle} id={headingId}>
            {step !== undefined && <span className={styles.step} aria-hidden="true">{step}</span>}
            {title}
          </h2>
          {hint && <p className={styles.sectionHint}>{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
