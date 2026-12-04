// Fallback shown while a page streams in. Must be deterministic (no clock, no random).
export default function PageLoading() {
  return (
    <div aria-busy="true" aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 960 }}>
      <div style={{ height: 32, width: 220, borderRadius: 8, background: "var(--surface)", border: "1px solid var(--border)" }} />
      <div style={{ height: 14, width: 360, borderRadius: 6, background: "var(--surface)" }} />
      <div style={{ height: 140, borderRadius: 14, background: "var(--surface)", border: "1px solid var(--border)" }} />
      <span style={{ color: "var(--text-secondary)" }}>Laden...</span>
    </div>
  );
}
