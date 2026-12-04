// Temporary Electro Technics logo: red square, "Electro" over "Technics" in black.
// Final branding comes from company_settings later.
export function Logo({ size = 40, ink = "var(--foreground)", accent = "#ef4444" }: { size?: number; ink?: string; accent?: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.3 }}>
      <span
        aria-hidden
        style={{ width: size, height: size, background: accent, borderRadius: 2, flex: "none" }}
      />
      <span
        style={{
          display: "flex",
          flexDirection: "column",
          lineHeight: 1.05,
          fontWeight: 600,
          fontSize: size * 0.42,
          color: ink,
        }}
      >
        <span>Electro</span>
        <span>Technics</span>
      </span>
    </span>
  );
}
