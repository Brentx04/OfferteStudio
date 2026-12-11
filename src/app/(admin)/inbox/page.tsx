import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { groupInbox, type InboxMessage, type InboxNotification, type InboxRequest } from "@/lib/inbox";
import { InboxList } from "./inbox-list";
import { ReadButton } from "./read-button";

type One<T> = T | T[] | null;
const one = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const many = <T,>(v: One<T>): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

type Inv = { id: string; number: number; created_at: string };
type ReqRow = {
  id: string; title: string; status: string;
  clients: One<{ name: string; email: string }>;
  quotes: One<{ id: string; number: number; created_at: string; invoices: One<Inv> }>;
};
type NotificationRow = {
  id: string; type: string; title: string; read: boolean; created_at: string; request_id: string | null; quote_id: string | null;
  requests: One<ReqRow>;
};
type MessageRow = {
  id: string; quote_id: string; type: string; body: string | null; read: boolean; created_at: string;
  quotes: One<{ request_id: string | null; requests: One<ReqRow> }>;
};

const REQUEST = "requests(id, title, status, clients(name, email), quotes(id, number, created_at, invoices(id, number, created_at)))";

const toRequest = (r: ReqRow | null): InboxRequest | null =>
  r && {
    id: r.id, title: r.title, status: r.status,
    client: one(r.clients),
    quotes: many(r.quotes).map((q) => ({ id: q.id, number: q.number, created_at: q.created_at, invoices: many(q.invoices) })),
  };

export default async function InboxPage() {
  const supabase = await createClient();
  const [notes, msgs] = await Promise.all([
    supabase
      .from("notifications")
      .select(`id, type, title, body, read, created_at, request_id, quote_id, ${REQUEST}`)
      .order("created_at", { ascending: false })
      .limit(300)
      .overrideTypes<NotificationRow[]>(),
    supabase
      .from("messages")
      .select(`id, quote_id, type, body, read, created_at, quotes(request_id, ${REQUEST})`)
      .order("created_at", { ascending: false })
      .limit(300)
      .overrideTypes<MessageRow[]>(),
  ]);
  const error = notes.error ?? msgs.error;

  const notifications: InboxNotification[] = (notes.data ?? []).map((n) => ({
    id: n.id, type: n.type, title: n.title, read: n.read, created_at: n.created_at, request_id: n.request_id, quote_id: n.quote_id,
    request: toRequest(one(n.requests)),
  }));
  const messages: InboxMessage[] = (msgs.data ?? []).map((m) => {
    const q = one(m.quotes);
    return {
      id: m.id, quote_id: m.quote_id, type: m.type, body: m.body, read: m.read, created_at: m.created_at,
      request_id: q?.request_id ?? null, request: toRequest(one(q?.requests)),
    };
  });

  const groups = groupInbox(notifications, messages);
  const unread = groups.reduce((total, g) => total + g.unread, 0);

  return (
    <div className={ui.page}>
      <PageHeader
        title="Inbox"
        description={`Vragen en meldingen van klanten. ${unread > 0 ? `${unread} ongelezen.` : "Alles gelezen."}`}
        action={unread > 0 ? <ReadButton /> : undefined}
      />

      {error && <p className={ui.error} role="alert">De inbox kon niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && groups.length === 0 && <EmptyState title="Geen berichten" description="Zodra een klant een vraag stelt of reageert op een offerte, verschijnt dat hier." />}
      {groups.length > 0 && <InboxList groups={groups} />}
    </div>
  );
}
