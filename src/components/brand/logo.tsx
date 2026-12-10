import styles from "./logo.module.css";

// Company logo from company_settings: an uploaded image, or an accent square with the name.
// In dark theme the uploaded image sits on a light plate (see logo.module.css).
type LogoProps = { size?: number; ink?: string; accent?: string; name?: string; logoUrl?: string | null };

export function Logo({ size = 40, ink = "var(--foreground)", accent = "var(--accent)", name = "Electro Technics", logoUrl }: LogoProps) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logoUrl} alt={name} className={styles.image} style={{ height: size, width: "auto", maxWidth: size * 4 }} />
    );
  }
  const [first, ...rest] = name.trim().split(/\s+/);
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
          fontWeight: 500,
          fontSize: size * 0.42,
          color: ink,
        }}
      >
        <span>{first}</span>
        {rest.length > 0 && <span>{rest.join(" ")}</span>}
      </span>
    </span>
  );
}
