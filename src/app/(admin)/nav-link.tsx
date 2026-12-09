"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./shell.module.css";

export function NavLink({ href, icon, badge, children }: { href: string; icon: React.ReactNode; badge?: React.ReactNode; children: React.ReactNode }) {
  const active = usePathname().startsWith(href);
  const ref = useRef<HTMLAnchorElement>(null);
  // On the phone tab strip, bring the current page into view.
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [active]);
  return (
    <Link ref={ref} href={href} aria-current={active ? "page" : undefined} className={styles.link}>
      {icon}
      <span className={styles.linkLabel}>{children}</span>
      {badge}
    </Link>
  );
}
