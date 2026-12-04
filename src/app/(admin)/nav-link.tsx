"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const active = usePathname().startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      style={{
        padding: "8px 12px",
        borderRadius: 8,
        fontWeight: active ? 500 : 400,
        color: active ? "var(--accent-strong)" : "var(--foreground)",
        background: active ? "var(--accent-subtle)" : "transparent",
      }}
    >
      {children}
    </Link>
  );
}
