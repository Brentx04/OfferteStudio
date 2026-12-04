import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/arc/button/button";
import { signOut } from "@/app/login/actions";
import { NavLink } from "./nav-link";

const nav = [
  { href: "/pipeline", label: "Pipeline" },
  { href: "/aanvragen", label: "Aanvragen" },
  { href: "/componenten", label: "Componenten" },
  { href: "/inbox", label: "Inbox" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-shell" style={{ display: "grid", gridTemplateColumns: "240px 1fr", minHeight: "100vh" }}>
      <aside
        className="admin-aside"
        style={{
          borderRight: "1px solid var(--border)",
          background: "var(--surface)",
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 24,
        }}
      >
        <Logo size={34} />
        <nav style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          <Suspense
            fallback={nav.map((n) => (
              <span key={n.href} style={{ padding: "8px 12px" }}>{n.label}</span>
            ))}
          >
            {nav.map((n) => (
              <NavLink key={n.href} href={n.href}>
                {n.label}
              </NavLink>
            ))}
          </Suspense>
        </nav>
        <div style={{ display: "flex", gap: 8 }}>
          <ThemeToggle />
          <form action={signOut} style={{ flex: 1 }}>
            <Button type="submit" variant="secondary" style={{ width: "100%" }}>
              Uitloggen
            </Button>
          </form>
        </div>
      </aside>
      <main style={{ padding: 32, minWidth: 0 }}>
        <Suspense fallback={<p style={{ color: "var(--text-secondary)" }}>Laden...</p>}>
          {children}
        </Suspense>
      </main>
    </div>
  );
}
