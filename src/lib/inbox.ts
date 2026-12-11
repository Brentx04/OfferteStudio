// Pure grouping of inbox notifications and customer messages into one thread per request.
import { invoiceNumber, quoteNumber } from "@/lib/money";

export type InboxQuoteInput = {
  id: string;
  number: number;
  created_at: string;
  invoices: { id: string; number: number; created_at: string }[];
};

export type InboxRequest = {
  id: string;
  title: string;
  status: string;
  client: { name: string; email: string } | null;
  quotes: InboxQuoteInput[];
};

export type InboxNotification = {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  read: boolean;
  created_at: string;
  request_id: string | null;
  quote_id: string | null;
  request: InboxRequest | null;
};

export type InboxMessage = {
  id: string;
  quote_id: string;
  type: string;
  body: string | null;
  read: boolean;
  created_at: string;
  request_id: string | null;
  request: InboxRequest | null;
};

export type InboxEntry = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  at: string;
  read: boolean;
  quoteId: string | null;
};

export type InboxGroup = {
  requestId: string;
  title: string;
  status: string;
  client: { name: string; email: string } | null;
  quotes: { id: string; label: string }[];
  invoice?: { id: string; label: string };
  entries: InboxEntry[];
  unread: number;
  lastAt: string;
};

// Which customer message belongs to which notification type.
const MESSAGE_FOR: Record<string, string> = {
  question: "question",
  quote_rejected: "rejection",
  revision_request: "revision_request",
};
const KIND_OF_MESSAGE: Record<string, string> = {
  question: "question",
  rejection: "quote_rejected",
  revision_request: "revision_request",
};
const MESSAGE_TITLE: Record<string, string> = {
  question: "Vraag van de klant",
  rejection: "Offerte geweigerd",
  revision_request: "Aanpassing gevraagd",
};

// The notification is written right after the message, so the message sits just before it.
const BEFORE_MS = 2 * 60 * 1000;
const AFTER_MS = 5 * 1000;

const time = (iso: string) => Date.parse(iso);
const cleanBody = (b: string | null) => (b && b.trim() ? b : null);

function newGroup(requestId: string, r: InboxRequest | null, at: string): InboxGroup {
  const quotes = r?.quotes ?? [];
  const invoices = quotes.flatMap((q) => q.invoices).sort((a, b) => time(b.created_at) - time(a.created_at));
  return {
    requestId,
    title: r?.title ?? "Aanvraag",
    status: r?.status ?? "",
    client: r?.client ?? null,
    quotes: quotes.map((q) => ({ id: q.id, label: quoteNumber(q.number, q.created_at) })),
    invoice: invoices[0] ? { id: invoices[0].id, label: invoiceNumber(invoices[0].number, invoices[0].created_at) } : undefined,
    entries: [],
    unread: 0,
    lastAt: at,
  };
}

export function groupInbox(notifications: InboxNotification[], messages: InboxMessage[]): InboxGroup[] {
  const used = new Set<string>();
  const byQuote = new Map<string, InboxMessage[]>();
  for (const m of messages) {
    const list = byQuote.get(m.quote_id);
    if (list) list.push(m);
    else byQuote.set(m.quote_id, [m]);
  }

  const groups = new Map<string, InboxGroup>();
  const sorted = [...notifications].sort((a, b) => time(a.created_at) - time(b.created_at));

  for (const n of sorted) {
    if (!n.request_id) continue;
    let group = groups.get(n.request_id);
    if (!group) {
      group = newGroup(n.request_id, n.request, n.created_at);
      groups.set(n.request_id, group);
    }

    // Pair with the closest unused message of the matching type on the same quote.
    let body: string | null = null;
    const wanted = MESSAGE_FOR[n.type];
    if (wanted && n.quote_id) {
      const at = time(n.created_at);
      let best: InboxMessage | null = null;
      let bestGap = Infinity;
      for (const m of byQuote.get(n.quote_id) ?? []) {
        if (used.has(m.id) || m.type !== wanted) continue;
        const gap = at - time(m.created_at);
        if (gap < -AFTER_MS || gap > BEFORE_MS) continue;
        if (Math.abs(gap) < bestGap) { best = m; bestGap = Math.abs(gap); }
      }
      if (best) { used.add(best.id); body = cleanBody(best.body); }
    }
    if (body === null && n.body) {
      body = cleanBody(n.body);
    }

    group.entries.push({ id: n.id, kind: n.type, title: n.title, body, at: n.created_at, read: n.read, quoteId: n.quote_id });
    if (!n.read) group.unread += 1;
  }

  // Unpaired messages stay visible as their own entries, in a group of their own when no notification exists.
  for (const m of messages) {
    if (used.has(m.id) || !m.request_id) continue;
    let group = groups.get(m.request_id);
    if (!group) {
      group = newGroup(m.request_id, m.request, m.created_at);
      groups.set(m.request_id, group);
    }
    group.entries.push({
      id: m.id,
      kind: KIND_OF_MESSAGE[m.type] ?? m.type,
      title: MESSAGE_TITLE[m.type] ?? "Bericht van de klant",
      body: cleanBody(m.body),
      at: m.created_at,
      read: m.read,
      quoteId: m.quote_id,
    });
    if (!m.read) group.unread += 1;
  }

  const result = [...groups.values()];
  for (const g of result) {
    g.entries.sort((a, b) => time(a.at) - time(b.at));
    g.lastAt = g.entries[g.entries.length - 1]?.at ?? g.lastAt;
  }
  return result.sort((a, b) => time(b.lastAt) - time(a.lastAt));
}
