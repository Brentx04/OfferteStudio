// Temporary Electro Technics logo: red square, "Electro" over "Technics" in black.
// Final branding comes from company_settings later.
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.3 }}>
      <span
        aria-hidden
        style={{ width: size, height: size, background: "#ef4444", borderRadius: 2, flex: "none" }}
      />
      <span
        style={{
          display: "flex",
          flexDirection: "column",
          lineHeight: 1.05,
          fontWeight: 600,
          fontSize: size * 0.42,
          color: "var(--foreground)",
        }}
      >
        <span>Electro</span>
        <span>Technics</span>
      </span>
    </span>
  );
}
