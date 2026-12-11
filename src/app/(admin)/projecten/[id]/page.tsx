import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { MetricCard } from "@/components/arc/metric-card/metric-card";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { InvoiceStatusBadge, QuoteStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { eur, inclVat, invoiceNumber, quoteNumber } from "@/lib/money";
import { KIND_LABEL, statementTotals, type StatementKind } from "@/lib/progress";
import { formatMonth } from "@/lib/format";
import { loadProjects } from "../data";
import { ProjectStatusBadge, StatementStatusBadge } from "../badges";
import { NewStatementDialog } from "./new-statement-dialog";
import styles from "../projects.module.css";

type StatementRow = {
  id: string; number: number; kind: StatementKind; period: string; status: string;
  progress_lines: { planned_qty: number | string; unit_price: number | string; previous_qty: number | string; current_qty: number | string }[];
};

const KINDS: StatementKind[] = ["meetstaat", "meerwerk"];

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [projects, { data: statements }] = await Promise.all([
    loadProjects(supabase, id),
    supabase
      .from("progress_statements")
      .select("id, number, kind, period, status, progress_lines(planned_qty, unit_price, previous_qty, current_qty)")
      .eq("project_id", id)
      .order("number")
      .overrideTypes<StatementRow[]>(),
  ]);
  const project = projects[0];
  if (!project) notFound();

  const approvedMeerwerk = project.quotes.filter((q) => q.kind === "meerwerk" && q.status === "approved").length;
  const canCreate: Record<StatementKind, boolean> = { meetstaat: !!project.baseQuoteId, meerwerk: approvedMeerwerk > 0 };
  const hint: Record<StatementKind, string> = {
    meetstaat: "Opvolging van de hoeveelheden uit de basisofferte.",
    meerwerk: canCreate.meerwerk ? "Opvolging van de hoeveelheden uit de goedgekeurde meerwerkoffertes." : "Er is nog geen goedgekeurde meerwerkofferte.",
  };

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: "/projecten", label: "Projecten" }}
        title={project.name}
        badge={<ProjectStatusBadge status={project.status} />}
        description={[project.number, project.client || null].filter(Boolean).join(" · ")}
      />

      <div className={styles.metrics}>
        <MetricCard label="Geoffreerd" value={project.offered} prefix={"€ "} decimals={2} locale="nl-BE" context="Goedgekeurde offertes, excl. btw" />
        <MetricCard label="Gefactureerd" value={project.invoiced} prefix={"€ "} decimals={2} locale="nl-BE" context="Alle facturen van dit project, excl. btw" />
      </div>

      <Section title="Offertes" hint="De basisofferte en de meerwerkoffertes van dit project.">
        <div className={ui.group}>
          {project.quotes.length === 0 && <p className={ui.emptyText}>Nog geen offertes in dit project.</p>}
          {project.quotes.map((q) => (
            <Link key={q.id} href={`/offertes/${q.id}`} className={`${ui.rowLink} ${styles.row}`}>
              <div className={ui.rowMain}>
                <span className={ui.rowTitle}>{quoteNumber(q.number, q.createdAt)}</span>
                <span className={ui.rowMeta}>{q.kind === "basis" ? "Basisofferte" : "Meerwerk"}</span>
              </div>
              <div className={styles.end}>
                <span className={styles.num}>{eur.format(q.excl)}</span>
                <span className={styles.badgeCol}><QuoteStatusBadge status={q.status} /></span>
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Vorderingsstaten" hint="Per periode leg je vast hoeveel werk er is uitgevoerd. Na goedkeuring van de opdrachtgever kun je factureren.">
        {KINDS.map((kind) => {
          const list = (statements ?? []).filter((s) => s.kind === kind);
          return (
            <div key={kind} className={styles.kindBlock}>
              <div className={styles.kindHead}>
                <div>
                  <h3 className={styles.kindTitle}>{KIND_LABEL[kind]}</h3>
                  <p className={ui.rowMeta}>{hint[kind]}</p>
                </div>
                {canCreate[kind] && <NewStatementDialog projectId={project.id} kind={kind} />}
              </div>
              {list.length > 0 && (
                <div className={ui.group}>
                  {list.map((s) => {
                    const totals = statementTotals(s.progress_lines.map((l) => ({
                      planned_qty: Number(l.planned_qty), unit_price: Number(l.unit_price), previous_qty: Number(l.previous_qty), current_qty: Number(l.current_qty),
                    })));
                    return (
                      <Link key={s.id} href={`/projecten/${project.id}/vorderingsstaten/${s.id}`} className={`${ui.rowLink} ${styles.row}`}>
                        <div className={ui.rowMain}>
                          <span className={ui.rowTitle}>Vorderingsstaat {s.number}</span>
                          <span className={ui.rowMeta}>{formatMonth(s.period)}</span>
                        </div>
                        <div className={styles.end}>
                          <span className={styles.num}>{eur.format(totals.current)}</span>
                          <span className={styles.badgeCol}><StatementStatusBadge status={s.status} /></span>
                          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </Section>

      <Section title="Facturen">
        <div className={ui.group}>
          {project.invoices.length === 0 && <p className={ui.emptyText}>Nog geen facturen voor dit project.</p>}
          {project.invoices.map((i) => (
            <Link key={i.id} href={`/facturen/${i.id}`} className={`${ui.rowLink} ${styles.row}`}>
              <div className={ui.rowMain}>
                <span className={ui.rowTitle}>{invoiceNumber(i.number, i.createdAt)}</span>
                <span className={ui.rowMeta}>
                  {i.kind === "vordering" ? "Vorderingsfactuur" : "Voorschot"} · {eur.format(inclVat(i.excl, i.vatRate))} incl. btw
                </span>
              </div>
              <div className={styles.end}>
                <span className={styles.num}>{eur.format(i.excl)}</span>
                <span className={styles.badgeCol}><InvoiceStatusBadge status={i.status} /></span>
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      </Section>
    </div>
  );
}
