import styles from "@/components/ui/ui.module.css";

// Fallback shown while a page streams in. Must be deterministic (no clock, no random).
export default function PageLoading() {
  return (
    <div className={styles.page} aria-busy="true" aria-live="polite">
      <div className={styles.skel} style={{ height: 36, width: 240 }} />
      <div className={styles.skel} style={{ height: 16, width: 380, maxWidth: "100%" }} />
      <div className={styles.skel} style={{ height: 72 }} />
      <div className={styles.skel} style={{ height: 72 }} />
      <div className={styles.skel} style={{ height: 72 }} />
      <span className={styles.muted}>Laden...</span>
    </div>
  );
}
