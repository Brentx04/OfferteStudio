import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompany } from "@/lib/company";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { KIND_LABEL, projectNumber, STATUS_LABEL } from "@/lib/progress";
import { formatMonth } from "@/lib/format";
import { PrintButton } from "@/app/(admin)/offertes/[id]/voorbeeld/print-button";
import { StatementTable } from "@/app/(admin)/projecten/statement-table";
import { loadStatement } from "@/app/(admin)/projecten/[id]/vorderingsstaten/[sid]/data";
import clientStyles from "@/app/q/[token]/client.module.css";
import styles from "@/app/(admin)/projecten/[id]/vorderingsstaten/[sid]/afdruk/print.module.css";

export const metadata: Metadata = { title: "Vorderingsstaat afdrukken", robots: { index: false, follow: false } };

export default function ClientStatementPrintPage({ params }: { params: Promise<{ token: string }> }) {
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
  // Only submitted or approved statements are shown to the client.
  if (!st || (st.status !== "ingediend" && st.status !== "goedgekeurd")) notFound();

  return (
    <div className={clientStyles.page}>
      <div className={`${clientStyles.bar} no-print`}>
        <Logo size={30} name={company.name} logoUrl={company.logo_url} accent={company.accent_color} />
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-3)" }}>
          <PrintButton />
          <ThemeToggle />
        </div>
      </div>
      <div className={clientStyles.wrap}>
        <article className={`doc-pages-wrap ${styles.paper}`}>
          <header className={styles.head}>
            <div>
              <h1 className={styles.title}>Vorderingsstaat {st.number}</h1>
              <p className={styles.meta}>{KIND_LABEL[st.kind]} · {formatMonth(st.period)}</p>
            </div>
            <div className={styles.company}>
              <strong>{company.name}</strong>
              {company.address && <span>{company.address}</span>}
              {(company.postal_code || company.city) && <span>{[company.postal_code, company.city].filter(Boolean).join(" ")}</span>}
              {company.vat_number && <span>BTW {company.vat_number}</span>}
            </div>
          </header>
          <dl className={styles.facts}>
            <div><dt>Project</dt><dd>{projectNumber(st.projectNumber, st.projectCreatedAt)} · {st.projectName}</dd></div>
            <div><dt>Opdrachtgever</dt><dd>{st.client || "Onbekend"}</dd></div>
            <div><dt>Status</dt><dd>{STATUS_LABEL[st.status]}</dd></div>
          </dl>

          <StatementTable lines={st.lines} />
        </article>
      </div>
    </div>
  );
}
