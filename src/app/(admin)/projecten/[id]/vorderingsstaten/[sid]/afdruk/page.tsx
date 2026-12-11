import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCompany } from "@/lib/company";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { KIND_LABEL, projectNumber, STATUS_LABEL } from "@/lib/progress";
import { formatMonth } from "@/lib/format";
import { PrintButton } from "@/app/(admin)/offertes/[id]/voorbeeld/print-button";
import { StatementTable } from "../../../../statement-table";
import { loadStatement } from "../data";
import styles from "./print.module.css";

export default async function StatementPrintPage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const [st, company] = await Promise.all([loadStatement(await createClient(), sid, "id", id), getCompany()]);
  if (!st) notFound();

  const title = `Vorderingsstaat ${st.number}`;
  return (
    <div className={ui.page}>
      <div className="no-print">
        <PageHeader
          back={{ href: `/projecten/${st.projectId}/vorderingsstaten/${st.id}`, label: "Terug naar de vorderingsstaat" }}
          title="Afdruk"
          description="Zo ziet de opdrachtgever de vorderingsstaat. Opslaan als PDF opent het afdrukvenster. Kies bij het afdrukken liggend papier."
          action={<PrintButton />}
        />
      </div>

      <article className={`doc-pages-wrap ${styles.paper}`}>
        <header className={styles.head}>
          <div>
            <h2 className={styles.title}>{title}</h2>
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

        <div className={styles.sign}>
          <div><span>Voor akkoord, de opdrachtgever</span></div>
          <div><span>Datum en handtekening</span></div>
        </div>
      </article>
    </div>
  );
}
