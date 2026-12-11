"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import ui from "@/components/ui/ui.module.css";
import type { InboxGroup } from "@/lib/inbox";
import { statusLabel } from "@/lib/pipeline";
import { matchesQuery } from "@/lib/search";
import { GroupReadButton } from "./read-button";
import s from "./inbox.module.css";

type View = "all" | "unread";

const VISIBLE = 4;

// Fixed zone so server and client print the same time.
const when = new Intl.DateTimeFormat("nl-BE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Brussels" });

const TONES: Record<string, "success" | "danger" | "warning" | "info"> = {
  quote_approved: "success",
  statement_approved: "success",
  quote_rejected: "danger",
  statement_rejected: "danger",
  revision_request: "warning",
};
const KINDS: Record<string, string> = {
  question: "Vraag",
  quote_approved: "Goedgekeurd",
  quote_rejected: "Geweigerd",
  revision_request: "Aanpassing gevraagd",
  statement_approved: "Vorderingsstaat goedgekeurd",
  statement_rejected: "Vorderingsstaat afgekeurd",
};
const tone = (t: string) => TONES[t] ?? "info";
const kind = (t: string) => KINDS[t] ?? t;

const matches = (g: InboxGroup, q: string) =>
  matchesQuery(q, [
    g.title,
    g.client?.name,
    g.client?.email,
    ...g.quotes.map((x) => x.label),
    g.invoice?.label,
    ...g.entries.flatMap((e) => [e.title, e.body]),
  ]);

export function InboxList({ groups }: { groups: InboxGroup[] }) {
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("all");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const unreadCount = useMemo(() => groups.filter((g) => g.unread > 0).length, [groups]);
  const visible = useMemo(
    () => groups.filter((g) => (view === "all" || g.unread > 0) && matches(g, q)),
    [groups, view, q],
  );

  const options = [
    { value: "all", label: "Alles", accessory: <Badge size="sm">{groups.length}</Badge> },
    { value: "unread", label: "Ongelezen", accessory: <Badge size="sm">{unreadCount}</Badge> },
  ];

  const expand = (id: string) => setExpanded((prev) => new Set(prev).add(id));
  const reset = () => { setQ(""); setView("all"); };

  return (
    <>
      <div className={s.toolbar}>
        <div className={s.search}>
          <SearchField label="Zoek in inbox" placeholder="Klant, aanvraag, offertenummer of bericht" value={q} onValueChange={setQ} />
        </div>
        <SegmentedControl label="Weergave" options={options} value={view} onValueChange={(v) => setView(v as View)} />
      </div>

      {visible.length === 0 ? (
        view === "unread" && !q ? (
          <EmptyState title="Alles gelezen" description="Er zijn geen ongelezen berichten meer." />
        ) : (
          <EmptyState
            title="Niets gevonden"
            description="Pas je zoekopdracht aan om meer berichten te zien."
            action={<Button variant="secondary" onClick={reset}>Filters wissen</Button>}
          />
        )
      ) : (
        <div className={s.list}>
          {visible.map((g) => {
            const open = expanded.has(g.requestId) || g.entries.length <= VISIBLE;
            const entries = open ? g.entries : g.entries.slice(-VISIBLE);
            const hidden = g.entries.length - entries.length;
            // The request status is only shown when the newest entry does not already say the same.
            const last = g.entries[g.entries.length - 1];
            const showStatus = g.status !== "" && (!last || kind(last.kind) !== statusLabel(g.status));
            return (
              <article key={g.requestId} className={s.card}>
                <header className={s.head}>
                  <div className={s.who}>
                    <div className={s.titleRow}>
                      <h2 className={s.title}>
                        <Link href={`/aanvragen/${g.requestId}`} className={s.titleLink}>{g.title}</Link>
                      </h2>
                    </div>
                    {(g.client || showStatus) && (
                      <span className={s.meta}>
                        {[g.client && `${g.client.name} · ${g.client.email}`, showStatus && `Status: ${statusLabel(g.status)}`].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </div>
                  {g.unread > 0 && (
                    <div className={s.headEnd}>
                      <Badge size="sm" tone="info">{g.unread} ongelezen</Badge>
                      <GroupReadButton requestId={g.requestId} />
                    </div>
                  )}
                </header>

                {hidden > 0 && (
                  <Button variant="ghost" size="sm" className={s.more} onClick={() => expand(g.requestId)}>
                    Toon {hidden} eerdere {hidden === 1 ? "bericht" : "berichten"}
                  </Button>
                )}

                <ol className={s.timeline}>
                  {entries.map((e) => (
                    <li key={e.id} className={`${s.entry} ${e.read ? "" : s.entryUnread}`}>
                      <div className={s.entryTop}>
                        {!e.read && <span className={s.dot} role="img" aria-label="Ongelezen" />}
                        <Badge size="sm" tone={tone(e.kind)}>{kind(e.kind)}</Badge>
                        <span className={`${s.entryTitle} ${e.read ? "" : s.entryTitleUnread}`}>{e.title}</span>
                      </div>
                      <time className={s.time} dateTime={e.at}>{when.format(new Date(e.at))}</time>
                      {(e.body !== null || e.kind === "quote_rejected") && (
                        <blockquote className={s.msg}>
                          {e.body ?? <em className={ui.muted}>Geen reden opgegeven.</em>}
                        </blockquote>
                      )}
                    </li>
                  ))}
                </ol>

                {(g.quotes.length > 0 || g.invoice) && (
                  <footer className={s.links}>
                    {g.quotes.map((x) => (
                      <Link key={x.id} href={`/offertes/${x.id}`} className={s.link}>Open offerte {x.label}</Link>
                    ))}
                    {g.invoice && <Link href={`/facturen/${g.invoice.id}`} className={s.link}>Open factuur {g.invoice.label}</Link>}
                  </footer>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
