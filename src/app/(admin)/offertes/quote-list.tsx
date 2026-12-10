"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Select } from "@/components/arc/select/select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { QuoteStatusBadge } from "@/components/ui/status-badge";
import { eur } from "@/lib/money";
import { matchesQuery } from "@/lib/search";
import s from "./quotes.module.css";

export type QuoteRow = {
  id: string;
  label: string;
  version: number;
  client: string;
  title: string;
  project: string;
  kind: "basis" | "meerwerk";
  amountExcl: number;
  status: string;
  createdAt: string;
  sentAt: string | null;
  employee: string;
};

type Status = "all" | "draft" | "sent" | "approved" | "rejected" | "revision_requested";
type Kind = "all" | "basis" | "meerwerk";
type Filters = { q: string; status: Status; kind: Kind };

const STATUSES: Status[] = ["all", "draft", "sent", "approved", "rejected", "revision_requested"];
const KINDS: Kind[] = ["all", "basis", "meerwerk"];
const DEFAULTS: Filters = { q: "", status: "all", kind: "all" };

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "all", label: "Alle statussen" },
  { value: "draft", label: "Concept" },
  { value: "sent", label: "Verstuurd" },
  { value: "approved", label: "Goedgekeurd" },
  { value: "rejected", label: "Geweigerd" },
  { value: "revision_requested", label: "Aangepaste offerte gevraagd" },
];

// Fixed zone so server and client print the same day.
const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" });
const day = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "–");

function parse(params: URLSearchParams): Filters {
  const status = params.get("status") as Status;
  const kind = params.get("soort") as Kind;
  return {
    q: params.get("q") ?? "",
    status: STATUSES.includes(status) ? status : DEFAULTS.status,
    kind: KINDS.includes(kind) ? kind : DEFAULTS.kind,
  };
}

// Writes with the History API so typing never re-runs the server page.
function writeUrl(f: Filters) {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.status !== DEFAULTS.status) params.set("status", f.status);
  if (f.kind !== DEFAULTS.kind) params.set("soort", f.kind);
  const qs = params.toString();
  window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname);
}

const countLabel = (n: number) => `${n} ${n === 1 ? "offerte" : "offertes"}`;

export function QuoteList({ rows }: { rows: QuoteRow[] }) {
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

  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filters.status === "all" || r.status === filters.status) &&
          (filters.kind === "all" || r.kind === filters.kind) &&
          matchesQuery(filters.q, [r.label, r.client, r.title, r.project]),
      ),
    [rows, filters],
  );

  const kindCounts: Record<Kind, number> = {
    all: rows.length,
    basis: rows.filter((r) => r.kind === "basis").length,
    meerwerk: rows.filter((r) => r.kind === "meerwerk").length,
  };
  const kindOptions = KINDS.map((value) => ({
    value,
    label: { all: "Alle", basis: "Basis", meerwerk: "Meerwerk" }[value],
    accessory: <span className={s.count}><Badge size="sm">{kindCounts[value]}</Badge></span>,
  }));

  return (
    <div className={s.root}>
      <ListToolbar count={countLabel(visible.length)}>
        <SearchField label="Zoek offerte" placeholder="Nummer, klant, titel of project" value={filters.q} onValueChange={(q) => update({ q })} />
        <SegmentedControl label="Soort" options={kindOptions} value={filters.kind} onValueChange={(kind) => update({ kind: kind as Kind })} />
        <Select label="Status" options={STATUS_OPTIONS} value={filters.status} onValueChange={(status) => update({ status: status as Status })} />
      </ListToolbar>

      {visible.length === 0 ? (
        <EmptyState
          title="Geen offertes gevonden"
          description="Pas je zoekopdracht of filters aan om meer offertes te zien."
          action={<Button variant="secondary" onClick={() => update(DEFAULTS)}>Filters wissen</Button>}
        />
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Nummer</th>
                <th scope="col">Klant</th>
                <th scope="col">Titel</th>
                <th scope="col">Project</th>
                <th scope="col">Soort</th>
                <th scope="col" className={s.num}>Bedrag excl. btw</th>
                <th scope="col">Status</th>
                <th scope="col">Datum</th>
                <th scope="col">Verzonden</th>
                <th scope="col">Medewerker</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className={s.row}>
                  <td className={`${s.nowrap} ${s.first}`}>
                    <Link href={`/offertes/${r.id}`} className={s.link}>{r.label}</Link>
                    {r.version > 1 && <span className={s.version}>{` v${r.version}`}</span>}
                  </td>
                  <td data-label="Klant">{r.client || "–"}</td>
                  <td data-label="Titel" className={s.clip}>{r.title || "–"}</td>
                  <td data-label="Project" className={s.nowrap}>{r.project || "–"}</td>
                  <td data-label="Soort">{r.kind === "meerwerk" ? "Meerwerk" : "Basis"}</td>
                  <td data-label="Bedrag excl. btw" className={s.num}>{eur.format(r.amountExcl)}</td>
                  <td data-label="Status"><QuoteStatusBadge status={r.status} size="sm" /></td>
                  <td data-label="Datum" className={s.nowrap}>{day(r.createdAt)}</td>
                  <td data-label="Verzonden" className={s.nowrap}>{day(r.sentAt)}</td>
                  <td data-label="Medewerker" className={`${s.muted} ${s.clip}`}>{r.employee || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
