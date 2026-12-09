import Link from "next/link";
import type { AnchorHTMLAttributes } from "react";
import styles from "@/components/arc/button/button.module.css";
import own from "./button-link.module.css";

type Props = {
  href: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">;

// A navigation link that looks like an Arc Button. Same classes, so colours and the keyboard focus ring match.
export function ButtonLink({ href, variant = "secondary", size = "md", className, children, ...rest }: Props) {
  const classes = [styles.button, own.link, styles[variant], styles[size], className].filter(Boolean).join(" ");
  return (
    <Link href={href} className={classes} {...rest}>
      <span className={styles.labelPhase}>{children}</span>
    </Link>
  );
}
