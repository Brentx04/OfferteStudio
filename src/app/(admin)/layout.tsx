import { Suspense } from "react";
import { Boxes, BriefcaseBusiness, ClipboardList, FileText, Inbox, Kanban, LogOut, Receipt, Settings, Truck } from "lucide-react";
import { getCompany } from "@/lib/company";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/arc/button/button";
import { signOut } from "@/app/login/actions";
import { NavLink } from "./nav-link";
import { UnreadCount } from "./unread-count";
import styles from "./shell.module.css";

const icon = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;
const nav = [
  { href: "/pipeline", label: "Pipeline", icon: <Kanban {...icon} /> },
  { href: "/aanvragen", label: "Aanvragen", icon: <ClipboardList {...icon} /> },
  { href: "/offertes", label: "Offertes", icon: <FileText {...icon} /> },
  { href: "/projecten", label: "Projecten", icon: <BriefcaseBusiness {...icon} /> },
  { href: "/componenten", label: "Componenten", icon: <Boxes {...icon} /> },
  { href: "/leveranciers", label: "Leveranciers", icon: <Truck {...icon} /> },
  { href: "/inbox", label: "Inbox", icon: <Inbox {...icon} /> },
  { href: "/facturen", label: "Facturen", icon: <Receipt {...icon} /> },
  { href: "/instellingen", label: "Instellingen", icon: <Settings {...icon} /> },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const company = await getCompany();
  return (
    <div className={`admin-shell ${styles.shell}`}>
      <aside className={`admin-aside ${styles.aside}`}>
        <div className={styles.logo}>
          <Logo size={34} name={company.name} logoUrl={company.logo_url} accent={company.accent_color} />
        </div>
        <nav className={styles.nav} aria-label="Hoofdmenu">
          <Suspense
            fallback={nav.map((n) => (
              <span key={n.href} className={styles.link}>
                {n.icon}
                <span className={styles.linkLabel}>{n.label}</span>
              </span>
            ))}
          >
            {nav.map((n) => (
              <NavLink
                key={n.href}
                href={n.href}
                icon={n.icon}
                badge={n.href === "/inbox" ? <Suspense fallback={null}><UnreadCount /></Suspense> : undefined}
              >
                {n.label}
              </NavLink>
            ))}
          </Suspense>
        </nav>
        <div className={styles.tools}>
          <ThemeToggle />
          <form action={signOut}>
            <Button type="submit" variant="secondary">
              <LogOut size={16} strokeWidth={1.75} aria-hidden="true" /> Uitloggen
            </Button>
          </form>
        </div>
      </aside>
      <main className={styles.main}>
        <div className={styles.content}>
          <Suspense fallback={<p style={{ color: "var(--text-secondary)" }}>Laden…</p>}>{children}</Suspense>
        </div>
      </main>
    </div>
  );
}
