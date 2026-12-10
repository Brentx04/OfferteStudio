"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { MetricCard } from "@/components/arc/metric-card/metric-card";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Select } from "@/components/arc/select/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { InvoiceStatusBadge } from "@/components/ui/status-badge";
import { eur, round2 } from "@/lib/money";
import { matchesQuery } from "@/lib/search";
import s from "./invoices.module.css";

export type InvoiceRow = {
  id: string;
  label: string;
  client: string;
  requestTitle: string;
  quoteLabel: string;
  project: string;
  kind: "voorschot" | "vordering";
  percentage: number;
  totalIncl: number;
  outstanding: number;
  status: string;
  createdAt: string;
  dueDate: string;
  sentAt: string | null;
  paidAt: string | null;
};

type Status = "all" | "created" | "sent" | "paid";
type Sort = "new" | "old" | "high" | "low";
type Kind = "all" | "voorschot" | "vordering";
type Filters = { q: string; status: Status; kind: Kind; sort: Sort };

const STATUSES: Status[] = ["all", "created", "sent", "paid"];
const KINDS: Kind[] = ["all", "voorschot", "vordering"];
const SORTS: Sort[] = ["new", "old", "high", "low"];
const DEFAULTS: Filters = { q: "", status: "all", kind: "all", sort: "new" };

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "all", label: "Alle soorten" },
  { value: "voorschot", label: "Voorschot" },
  { value: "vordering", label: "Vordering" },
];

const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: "new", label: "Nieuwste eerst" },
  { value: "old", label: "Oudste eerst" },
  { value: "high", label: "Hoogste bedrag" },
  { value: "low", label: "Laagste bedrag" },
];

// Fixed zone so server and client print the same day.
const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" });

const day = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "–");

function parse(params: URLSearchParams): Filters {
  const status = params.get("status") as Status;
  const kind = params.get("soort") as Kind;
  const sort = params.get("sort") as Sort;
  return {
    q: params.get("q") ?? "",
    status: STATUSES.includes(status) ? status : DEFAULTS.status,
    kind: KINDS.includes(kind) ? kind : DEFAULTS.kind,
    sort: SORTS.includes(sort) ? sort : DEFAULTS.sort,
  };
}

// Writes with the History API so typing never re-runs the server page.
function writeUrl(f: Filters) {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.status !== DEFAULTS.status) params.set("status", f.status);
  if (f.kind !== DEFAULTS.kind) params.set("soort", f.kind);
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
        (filters.kind === "all" || r.kind === filters.kind) &&
        matchesQuery(filters.q, [r.label, r.client, r.quoteLabel, r.requestTitle, r.project]),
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
        <SearchField label="Zoek factuur" placeholder="Nummer, klant, offerte of project" value={filters.q} onValueChange={(q) => update({ q })} />
        <SegmentedControl label="Status" options={options} value={filters.status} onValueChange={(status) => update({ status: status as Status })} />
        <Select label="Soort" options={KIND_OPTIONS} value={filters.kind} onValueChange={(kind) => update({ kind: kind as Kind })} />
        <Select label="Sorteren" options={SORT_OPTIONS} value={filters.sort} onValueChange={(sort) => update({ sort: sort as Sort })} />
      </ListToolbar>

      {visible.length === 0 ? (
        <EmptyState
          title="Geen facturen gevonden"
          description="Pas je zoekopdracht of filters aan om meer facturen te zien."
          action={<Button variant="secondary" onClick={() => update(DEFAULTS)}>Filters wissen</Button>}
        />
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Nummer</th>
                <th scope="col">Klant</th>
                <th scope="col">Soort</th>
                <th scope="col" className={s.num}>Bedrag incl. btw</th>
                <th scope="col" className={s.num}>Openstaand</th>
                <th scope="col">Status</th>
                <th scope="col">Datum</th>
                <th scope="col">Vervaldatum</th>
                <th scope="col">Project</th>
                <th scope="col">Verzonden</th>
                <th scope="col">Betaald</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className={s.row}>
                  <td className={`${s.nowrap} ${s.first}`}>
                    <Link href={`/facturen/${r.id}`} className={s.link}>{r.label}</Link>
                  </td>
                  <td data-label="Klant">
                    {r.client || "–"}
                    {r.requestTitle && <span className={s.sub}>{r.requestTitle}</span>}
                  </td>
                  <td data-label="Soort">
                    {r.kind === "vordering" ? "Vordering" : `Voorschot ${r.percentage}%`}
                    {r.quoteLabel && <span className={s.sub}>{`op ${r.quoteLabel}`}</span>}
                  </td>
                  <td data-label="Bedrag incl. btw" className={s.num}>{eur.format(r.totalIncl)}</td>
                  <td data-label="Openstaand" className={s.num}>{eur.format(r.outstanding)}</td>
                  <td data-label="Status"><InvoiceStatusBadge status={r.status} size="sm" /></td>
                  <td data-label="Datum" className={s.nowrap}>{day(r.createdAt)}</td>
                  <td data-label="Vervaldatum" className={s.nowrap}>{day(r.dueDate)}</td>
                  <td data-label="Project" className={s.nowrap}>{r.project || "–"}</td>
                  <td data-label="Verzonden" className={s.nowrap}>{day(r.sentAt)}</td>
                  <td data-label="Betaald" className={s.nowrap}>{r.status === "paid" ? day(r.paidAt) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
