import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { ProjectStatusBadge } from "./badges";
import ui from "@/components/ui/ui.module.css";
import { eur, quoteNumber } from "@/lib/money";
import { loadProjects } from "./data";
import { CreateProjectButton } from "./create-project-button";
import styles from "./projects.module.css";

type OpenQuote = {
  id: string; number: number; created_at: string; request_id: string;
  requests: { title: string; clients: { name: string } | { name: string }[] | null } | { title: string; clients: { name: string } | { name: string }[] | null }[] | null;
};

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export default async function ProjectsPage() {
  const supabase = await createClient();
  const [projects, { data: open }] = await Promise.all([
    loadProjects(supabase),
    supabase
      .from("quotes")
      .select("id, number, created_at, request_id, requests(title, clients(name))")
      .eq("status", "approved")
      .is("project_id", null)
      .order("number", { ascending: false })
      .overrideTypes<OpenQuote[]>(),
  ]);

  const withProject = new Set(projects.map((p) => p.requestId));

  return (
    <div className={ui.page}>
      <PageHeader
        title="Projecten"
        description="Een project start zodra een klant een offerte goedkeurt. Later goedgekeurde offertes voor dezelfde aanvraag worden meerwerk."
      />

      {projects.length === 0 && (open ?? []).length === 0 && (
        <EmptyState title="Nog geen projecten" description="Zodra een klant een offerte goedkeurt, maakt de app hier een project voor aan." />
      )}

      {projects.length > 0 && (
        <div className={ui.group}>
          {projects.map((p) => {
            const meerwerk = p.quotes.filter((q) => q.kind === "meerwerk").length;
            const base = p.quotes.find((q) => q.id === p.baseQuoteId);
            return (
              <Link key={p.id} href={`/projecten/${p.id}`} className={`${ui.rowLink} ${styles.row}`}>
                <div className={ui.rowMain}>
                  <span className={ui.rowTitle}>{p.number} · {p.name}</span>
                  <span className={ui.rowMeta}>
                    {[
                      p.client || null,
                      base ? `Basisofferte ${quoteNumber(base.number, base.createdAt)}` : "Geen basisofferte",
                      `${meerwerk} ${meerwerk === 1 ? "meerwerk" : "meerwerken"}`,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <div className={styles.end}>
                  <div className={styles.amounts}>
                    <span className={styles.amountMain}>{eur.format(p.offered)} geoffreerd</span>
                    <span className={styles.amountSub}>{eur.format(p.invoiced)} gefactureerd (excl. btw)</span>
                  </div>
                  <span className={styles.badgeCol}><ProjectStatusBadge status={p.status} /></span>
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {(open ?? []).length > 0 && (
        <Section title="Goedgekeurde offertes zonder project" hint="Deze offertes zijn goedgekeurd maar nog niet aan een project gekoppeld.">
          <div className={ui.group}>
            {(open ?? []).map((q) => {
              const req = first(q.requests);
              const client = first(req?.clients)?.name;
              return (
                <div key={q.id} className={styles.plain}>
                  <div className={ui.rowMain}>
                    <span className={ui.rowTitle}>{quoteNumber(q.number, q.created_at)} · {req?.title ?? "Offerte"}</span>
                    {client && <span className={ui.rowMeta}>{client}</span>}
                  </div>
                  <CreateProjectButton quoteId={q.id} label={withProject.has(q.request_id) ? "Koppelen als meerwerk" : "Project aanmaken"} />
                </div>
              );
            })}
          </div>
        </Section>
      )}
    </div>
  );
}
