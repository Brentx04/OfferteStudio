"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./shell.module.css";

export function NavLink({ href, icon, badge, children }: { href: string; icon: React.ReactNode; badge?: React.ReactNode; children: React.ReactNode }) {
  const active = usePathname().startsWith(href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={styles.link}>
      {icon}
      <span className={styles.linkLabel}>{children}</span>
      {badge}
    </Link>
  );
}
