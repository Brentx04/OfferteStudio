import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompany } from "@/lib/company";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { ButtonLink } from "@/components/ui/button-link";
import { eur } from "@/lib/money";
import { KIND_LABEL, projectNumber, statementTotals } from "@/lib/progress";
import { formatMonth } from "@/lib/format";
import { StatementTable } from "@/app/(admin)/projecten/statement-table";
import { loadStatement } from "@/app/(admin)/projecten/[id]/vorderingsstaten/[sid]/data";
import styles from "@/app/q/[token]/client.module.css";
import { ApprovalActions } from "./approval-actions";

export const metadata: Metadata = { title: "Uw vorderingsstaat", robots: { index: false, follow: false } };

export default function ClientStatementPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p style={{ padding: "var(--space-8)", color: "var(--text-secondary)" }}>Laden...</p>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) notFound();
  const [st, company] = await Promise.all([loadStatement(createAdminClient(), token, "token"), getCompany()]);
  // A concept is never shown: only submitted statements have a usable link.
  if (!st || st.status === "concept") notFound();

  const totals = statementTotals(st.lines.map((l) => ({ planned_qty: l.planned_qty, unit_price: l.unit_price, previous_qty: l.previous_qty, current_qty: l.current_qty })));

  return (
    <div className={styles.page}>
      <div className={`${styles.bar} no-print`}>
        <Logo size={30} name={company.name} logoUrl={company.logo_url} accent={company.accent_color} />
        <ThemeToggle />
      </div>
      <div className={styles.wrap}>
        <div className={styles.intro}>
          <h1 className={styles.title}>Uw vorderingsstaat van {company.name}</h1>
          <p className={styles.lead}>
            Vorderingsstaat {st.number} ({KIND_LABEL[st.kind].toLowerCase()}) voor {formatMonth(st.period)}, project {projectNumber(st.projectNumber, st.projectCreatedAt)} {st.projectName}.
            Controleer de uitgevoerde hoeveelheden. Daarna kunt u de staat goedkeuren of afkeuren met een opmerking.
          </p>
        </div>

        <div className={styles.grid}>
          <div className={styles.doc}>
            <StatementTable lines={st.lines} />
          </div>

          <aside className={styles.aside} aria-label="Bedragen en keuzes">
            <div className={styles.price}>
              <span className={styles.priceLabel}>Deze periode, excl. btw</span>
              <span className={styles.priceValue}>{eur.format(totals.current)}</span>
            </div>
            <div className={styles.rows}>
              <div className={styles.row}><span>Vorige periodes</span><span className={styles.rowValue}>{eur.format(totals.previous)}</span></div>
              <div className={styles.row}><span>Cumul</span><span className={styles.rowValue}>{eur.format(totals.cumulative)}</span></div>
              <div className={styles.row}><span>Voorzien totaal</span><span className={styles.rowValue}>{eur.format(totals.planned)}</span></div>
            </div>
            <ApprovalActions token={token} status={st.status as "ingediend" | "goedgekeurd" | "afgekeurd"} />
            {st.status === "goedgekeurd" && st.invoiceId && (
              <ButtonLink href={`/v/${token}/factuur`} variant="secondary">Factuur bekijken</ButtonLink>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
