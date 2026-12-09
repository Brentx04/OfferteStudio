import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import styles from "./inbox.module.css";
import { invoiceNumber, quoteNumber } from "@/lib/money";
import { ReadButton } from "./read-button";

type Inv = { id: string; number: number; created_at: string };
type Msg = { id: string; type: string; body: string | null; created_at: string };
type Row = {
  id: string; type: string; title: string; read: boolean; created_at: string; quote_id: string | null;
  quotes: { number: number; created_at: string; invoices: Inv | Inv[] | null; messages: Msg[]; requests: { title: string; clients: { name: string; email: string } | null } | null } | null;
};

const when = new Intl.DateTimeFormat("nl-BE", { dateStyle: "medium", timeStyle: "short" });
const tone = (t: string) => (t === "quote_approved" ? "success" : t === "quote_rejected" ? "danger" : t === "revision_request" ? "warning" : "info");
const kind = (t: string) => ({ question: "Vraag", quote_approved: "Goedgekeurd", quote_rejected: "Geweigerd", revision_request: "Aanpassing gevraagd" })[t] ?? t;

export default async function InboxPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, title, read, created_at, quote_id, quotes(number, created_at, invoices(id, number, created_at), messages(id, type, body, created_at), requests(title, clients(name, email)))")
    .order("created_at", { ascending: false })
    .limit(100)
    .overrideTypes<Row[]>();
  const rows = data ?? [];
  const unread = rows.filter((r) => !r.read).length;

  return (
    <div className={`${ui.page} ${ui.narrow}`}>
      <PageHeader
        title="Inbox"
        description={`Vragen en meldingen van klanten. ${unread > 0 ? `${unread} ongelezen.` : "Alles gelezen."}`}
        action={unread > 0 ? <ReadButton /> : undefined}
      />

      {error && <p className={ui.error} role="alert">De inbox kon niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && rows.length === 0 && <EmptyState title="Geen berichten" description="Zodra een klant een vraag stelt of reageert op een offerte, verschijnt dat hier." />}

      {rows.length > 0 && (
        <div className={ui.group}>
          {rows.map((r) => {
            const msgs = (r.quotes?.messages ?? []).filter((m) => (r.type === "question" ? m.type === "question" : m.type !== "question"));
            const client = r.quotes?.requests?.clients;
            const inv = r.quotes?.invoices;
            const invoice = r.type === "quote_approved" ? (Array.isArray(inv) ? inv[0] : inv) : undefined;
            return (
              <article key={r.id} className={`${styles.item} ${r.read ? "" : styles.itemUnread}`}>
                <div className={styles.top}>
                  <div className={styles.who}>
                    <div className={styles.titleRow}>
                      {!r.read && <span className={styles.dot} role="img" aria-label="Ongelezen" />}
                      <Badge size="sm" tone={tone(r.type)}>{kind(r.type)}</Badge>
                      <h2 className={`${styles.title} ${r.read ? "" : styles.titleUnread}`}>{r.title}</h2>
                    </div>
                    <span className={styles.meta}>
                      {client ? `${client.name} · ${client.email} · ` : ""}{when.format(new Date(r.created_at))}
                    </span>
                  </div>
                  {!r.read && <ReadButton id={r.id} />}
                </div>

                {msgs.map((m) => (
                  <p key={m.id} className={styles.msg}>
                    {m.body ?? <em className={ui.muted}>Geen reden opgegeven.</em>}
                  </p>
                ))}

                {r.quote_id && r.quotes && (
                  <Link href={`/offertes/${r.quote_id}`} className={styles.link}>
                    Open offerte {quoteNumber(r.quotes.number, r.quotes.created_at)}
                  </Link>
                )}
                {invoice && (
                  <Link href={`/facturen/${invoice.id}`} className={styles.link}>
                    Open factuur {invoiceNumber(invoice.number, invoice.created_at)}
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
