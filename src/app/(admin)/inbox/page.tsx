import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { quoteNumber } from "@/lib/money";
import { ReadButton } from "./read-button";

type Msg = { id: string; type: string; body: string | null; created_at: string };
type Row = {
  id: string; type: string; title: string; read: boolean; created_at: string; quote_id: string | null;
  quotes: { number: number; created_at: string; messages: Msg[]; requests: { title: string; clients: { name: string; email: string } | null } | null } | null;
};

const when = new Intl.DateTimeFormat("nl-BE", { dateStyle: "medium", timeStyle: "short" });
const tone = (t: string) => (t === "quote_approved" ? "success" : t === "quote_rejected" ? "danger" : t === "revision_request" ? "warning" : "info");
const kind = (t: string) => ({ question: "Vraag", quote_approved: "Goedgekeurd", quote_rejected: "Geweigerd", revision_request: "Aangepaste offerte" })[t] ?? t;

export default async function InboxPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, title, read, created_at, quote_id, quotes(number, created_at, messages(id, type, body, created_at), requests(title, clients(name, email)))")
    .order("created_at", { ascending: false })
    .limit(100)
    .overrideTypes<Row[]>();
  const rows = data ?? [];
  const unread = rows.filter((r) => !r.read).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 860 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 500 }}>Inbox</h1>
          <p style={{ color: "var(--text-secondary)", marginTop: 4 }}>
            Vragen en meldingen van klanten. {unread > 0 ? `${unread} ongelezen.` : "Alles gelezen."}
          </p>
        </div>
        {unread > 0 && <ReadButton />}
      </header>

      {error && <p style={{ color: "var(--danger)" }}>De inbox kon niet geladen worden.</p>}
      {!error && rows.length === 0 && <EmptyState title="Geen berichten" description="Vragen en meldingen van klanten verschijnen hier." />}

      {rows.map((r) => {
        const msgs = (r.quotes?.messages ?? []).filter((m) => (r.type === "question" ? m.type === "question" : m.type !== "question"));
        const client = r.quotes?.requests?.clients;
        return (
          <article
            key={r.id}
            style={{
              background: "var(--surface)",
              border: `1px solid ${r.read ? "var(--border)" : "var(--accent)"}`,
              borderRadius: 14,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Badge size="sm" tone={tone(r.type)}>{kind(r.type)}</Badge>
                  <strong style={{ fontWeight: r.read ? 400 : 500 }}>{r.title}</strong>
                </div>
                <span style={{ color: "var(--text-secondary)", fontSize: 14 }}>
                  {client ? `${client.name} · ${client.email} · ` : ""}{when.format(new Date(r.created_at))}
                </span>
              </div>
              {!r.read && <ReadButton id={r.id} />}
            </div>

            {msgs.map((m) => (
              <p key={m.id} style={{ whiteSpace: "pre-wrap", background: "var(--background)", borderRadius: 10, padding: "10px 14px" }}>
                {m.body ?? <em style={{ color: "var(--text-secondary)" }}>Geen reden opgegeven.</em>}
              </p>
            ))}

            {r.quote_id && r.quotes && (
              <Link href={`/offertes/${r.quote_id}`} style={{ color: "var(--accent-strong)" }}>
                Naar offerte {quoteNumber(r.quotes.number, r.quotes.created_at)}
              </Link>
            )}
          </article>
        );
      })}
    </div>
  );
}
