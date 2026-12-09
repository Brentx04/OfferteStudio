"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { MetricCard } from "@/components/arc/metric-card/metric-card";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Select } from "@/components/arc/select/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { InvoiceStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { eur, round2 } from "@/lib/money";
import { matchesQuery } from "@/lib/search";
import s from "./invoices.module.css";

export type InvoiceRow = {
  id: string;
  label: string;
  client: string;
  requestTitle: string;
  quoteLabel: string;
  percentage: number;
  totalIncl: number;
  status: string;
  createdAt: string;
  sentAt: string | null;
};

type Status = "all" | "created" | "sent" | "paid";
type Sort = "new" | "old" | "high" | "low";
type Filters = { q: string; status: Status; sort: Sort };

const STATUSES: Status[] = ["all", "created", "sent", "paid"];
const SORTS: Sort[] = ["new", "old", "high", "low"];
const DEFAULTS: Filters = { q: "", status: "all", sort: "new" };

const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "new", label: "Nieuwste eerst" },
  { value: "old", label: "Oudste eerst" },
  { value: "high", label: "Hoogste bedrag" },
  { value: "low", label: "Laagste bedrag" },
];

// Fixed zone so server and client print the same day.
const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" });

function parse(params: URLSearchParams): Filters {
  const status = params.get("status") as Status;
  const sort = params.get("sort") as Sort;
  return {
    q: params.get("q") ?? "",
    status: STATUSES.includes(status) ? status : DEFAULTS.status,
    sort: SORTS.includes(sort) ? sort : DEFAULTS.sort,
  };
}

// Writes with the History API so typing never re-runs the server page.
function writeUrl(f: Filters) {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.status !== DEFAULTS.status) params.set("status", f.status);
  if (f.sort !== DEFAULTS.sort) params.set("sort", f.sort);
  const qs = params.toString();
  window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname);
}

const sumOf = (rows: InvoiceRow[]) => round2(rows.reduce((total, r) => total + r.totalIncl, 0));
const countLabel = (n: number) => `${n} ${n === 1 ? "factuur" : "facturen"}`;

export function InvoiceList({ rows }: { rows: InvoiceRow[] }) {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => parse(new URLSearchParams(searchParams.toString())));

  // Back and forward restore the filters from the address bar.
  useEffect(() => {
    const onPop = () => setFilters(parse(new URLSearchParams(window.location.search)));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function update(patch: Partial<Filters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    writeUrl(next);
  }

  const stats = useMemo(() => {
    const open = rows.filter((r) => r.status !== "paid");
    const paid = rows.filter((r) => r.status === "paid");
    return {
      open: { sum: sumOf(open), n: open.length },
      paid: { sum: sumOf(paid), n: paid.length },
      sent: rows.filter((r) => r.status === "sent").length,
      created: rows.filter((r) => r.status === "created").length,
    };
  }, [rows]);
  const counts: Record<Status, number> = { all: rows.length, created: stats.created, sent: stats.sent, paid: stats.paid.n };

  const visible = useMemo(() => {
    const list = rows.filter(
      (r) =>
        (filters.status === "all" || r.status === filters.status) &&
        matchesQuery(filters.q, [r.label, r.client, r.quoteLabel, r.requestTitle]),
    );
    const byDate = (a: InvoiceRow, b: InvoiceRow) => a.createdAt.localeCompare(b.createdAt);
    return list.sort((a, b) =>
      filters.sort === "old" ? byDate(a, b)
        : filters.sort === "high" ? b.totalIncl - a.totalIncl
          : filters.sort === "low" ? a.totalIncl - b.totalIncl
            : byDate(b, a),
    );
  }, [rows, filters]);

  const options = STATUSES.map((value) => ({
    value,
    label: { all: "Alle", created: "Aangemaakt", sent: "Verstuurd", paid: "Betaald" }[value],
    accessory: <span className={s.count}><Badge size="sm">{counts[value]}</Badge></span>,
  }));

  return (
    <div className={s.root}>
      <div className={s.metrics}>
        <MetricCard label="Openstaand" value={stats.open.sum} prefix={"€\u00a0"} decimals={2} locale="nl-BE" context={`${countLabel(stats.open.n)} nog niet betaald`} />
        <MetricCard label="Betaald" value={stats.paid.sum} prefix={"€\u00a0"} decimals={2} locale="nl-BE" context={countLabel(stats.paid.n)} />
        <MetricCard label="Facturen" value={rows.length} context={`${stats.sent} verstuurd, ${stats.created} aangemaakt`} />
      </div>

      <ListToolbar count={countLabel(visible.length)}>
        <SearchField label="Zoek factuur" placeholder="Nummer, klant of offerte" value={filters.q} onValueChange={(q) => update({ q })} />
        <SegmentedControl label="Status" options={options} value={filters.status} onValueChange={(status) => update({ status: status as Status })} />
        <Select label="Sorteren" options={SORT_OPTIONS} value={filters.sort} onValueChange={(sort) => update({ sort: sort as Sort })} />
      </ListToolbar>

      {visible.length === 0 ? (
        <EmptyState
          title="Geen facturen gevonden"
          description="Pas je zoekopdracht of filters aan om meer facturen te zien."
          action={<Button variant="secondary" onClick={() => update(DEFAULTS)}>Filters wissen</Button>}
        />
      ) : (
        <div className={ui.group}>
          {visible.map((r) => (
            <Link key={r.id} href={`/facturen/${r.id}`} className={`${ui.rowLink} ${s.row}`}>
              <div className={ui.rowMain}>
                <span className={ui.rowTitle}>{[r.label, r.client].filter(Boolean).join(" · ")}</span>
                {r.requestTitle && <span className={ui.rowMeta}>{r.requestTitle}</span>}
                <span className={ui.rowMeta}>
                  {`Voorschot ${r.percentage}%${r.quoteLabel ? ` op ${r.quoteLabel}` : ""} · ${dateFmt.format(new Date(r.createdAt))}${r.sentAt ? ` · verstuurd op ${dateFmt.format(new Date(r.sentAt))}` : ""}`}
                </span>
              </div>
              <div className={`${ui.rowEnd} ${s.end}`}>
                <span className={s.amount}>{eur.format(r.totalIncl)}</span>
                <InvoiceStatusBadge status={r.status} />
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
