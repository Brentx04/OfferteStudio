"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Select } from "@/components/arc/select/select";
import { BulkMoveBar } from "@/components/ui/bulk-move-bar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { RequestStatusBadge } from "@/components/ui/status-badge";
import ui from "@/components/ui/ui.module.css";
import { PIPELINE, statusLabel, type PipelineStatus } from "@/lib/pipeline";
import { matchesQuery } from "@/lib/search";
import { WORK_TYPES, workTypeLabel } from "@/lib/work-types";
import { moveRequests } from "../pipeline/actions";
import s from "./requests.module.css";

export type RequestRow = {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  workTypes: string[];
  clientName: string;
  clientEmail: string;
  quotes: string[];
};

type Filters = { q: string; status: string; type: string };

const DEFAULTS: Filters = { q: "", status: "all", type: "all" };

// Fixed zone so server and client print the same day.
const dateFmt = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" });

function parse(params: URLSearchParams): Filters {
  const status = params.get("status") ?? "";
  const type = params.get("type") ?? "";
  return {
    q: params.get("q") ?? "",
    status: PIPELINE.some((p) => p.status === status) ? status : DEFAULTS.status,
    type: WORK_TYPES.some((t) => t.value === type) ? type : DEFAULTS.type,
  };
}

// Writes with the History API so typing never re-runs the server page.
function writeUrl(f: Filters) {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.status !== DEFAULTS.status) params.set("status", f.status);
  if (f.type !== DEFAULTS.type) params.set("type", f.type);
  const qs = params.toString();
  window.history.replaceState(window.history.state, "", qs ? `?${qs}` : window.location.pathname);
}

const countLabel = (n: number) => `${n} ${n === 1 ? "aanvraag" : "aanvragen"}`;

function visibleFor(rows: RequestRow[], f: Filters) {
  return rows.filter(
    (r) =>
      (f.status === "all" || r.status === f.status) &&
      (f.type === "all" || r.workTypes.includes(f.type)) &&
      matchesQuery(f.q, [r.title, r.clientName, r.clientEmail, ...r.quotes, ...r.workTypes.map(workTypeLabel)]),
  );
}

export function RequestList({ rows }: { rows: RequestRow[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => parse(new URLSearchParams(searchParams.toString())));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [announce, setAnnounce] = useState("");
  // The click carries the shift key; Radix reports only the new checked state afterwards.
  const shift = useRef(false);
  const anchor = useRef<string | null>(null);

  // Back and forward restore the filters from the address bar.
  useEffect(() => {
    const onPop = () => {
      const next = parse(new URLSearchParams(window.location.search));
      setFilters(next);
      setSelected((prev) => prune(prev, visibleFor(rows, next)));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [rows]);

  const visible = useMemo(() => visibleFor(rows, filters), [rows, filters]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.status, (map.get(r.status) ?? 0) + 1);
    return map;
  }, [rows]);

  const statusOptions = useMemo(
    () => [
      { value: "all", label: "Alle statussen" },
      ...PIPELINE.map((p) => ({ value: p.status, label: `${p.label} (${counts.get(p.status) ?? 0})` })),
    ],
    [counts],
  );

  const typeOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) for (const t of r.workTypes) map.set(t, (map.get(t) ?? 0) + 1);
    return [
      { value: "all", label: "Alle soorten" },
      ...WORK_TYPES.map((t) => ({ value: t.value, label: `${t.label} (${map.get(t.value) ?? 0})` })),
    ];
  }, [rows]);

  function prune(ids: ReadonlySet<string>, list: RequestRow[]) {
    const keep = new Set(list.map((r) => r.id));
    const next = [...ids].filter((id) => keep.has(id));
    return next.length === ids.size ? ids : new Set(next);
  }

  function update(patch: Partial<Filters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    writeUrl(next);
    setSelected((prev) => prune(prev, visibleFor(rows, next)));
    anchor.current = null;
  }

  // A row removed by a refresh must not stay selected.
  const picked = useMemo(() => {
    const ids = new Set(visible.map((r) => r.id));
    return new Set([...selected].filter((id) => ids.has(id)));
  }, [selected, visible]);

  function toggle(id: string, checked: boolean) {
    const next = new Set(selected);
    const from = anchor.current ? visible.findIndex((r) => r.id === anchor.current) : -1;
    const to = visible.findIndex((r) => r.id === id);
    if (shift.current && from >= 0 && to >= 0) {
      const [a, b] = from < to ? [from, to] : [to, from];
      for (const r of visible.slice(a, b + 1)) {
        if (checked) next.add(r.id);
        else next.delete(r.id);
      }
    } else if (checked) next.add(id);
    else next.delete(id);
    anchor.current = id;
    setSelected(next);
  }

  function toggleAll() {
    const everyPicked = visible.length > 0 && picked.size === visible.length;
    setSelected(everyPicked ? new Set() : new Set(visible.map((r) => r.id)));
    anchor.current = null;
  }

  async function move(status: PipelineStatus) {
    const ids = [...picked];
    const res = await moveRequests(ids, status);
    const movedIds = res.ok ? ids : Object.keys(res.positions ?? {});
    if (movedIds.length > 0) {
      const done = new Set(movedIds);
      setSelected((prev) => new Set([...prev].filter((id) => !done.has(id))));
      setAnnounce(`${countLabel(movedIds.length)} verplaatst naar ${statusLabel(status)}`);
      router.refresh();
    }
    return res.error ? { error: res.error } : {};
  }

  const all = visible.length > 0 && picked.size === visible.length;

  return (
    <div className={s.list} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && picked.size > 0) setSelected(new Set()); }}>
      <ListToolbar count={countLabel(visible.length)}>
        <SearchField label="Zoek aanvraag" placeholder="Titel, klant, soort werk of offerte" value={filters.q} onValueChange={(q) => update({ q })} />
        <Select label="Status" options={statusOptions} value={filters.status} onValueChange={(status) => update({ status })} />
        <Select label="Soort werk" options={typeOptions} value={filters.type} onValueChange={(type) => update({ type })} />
      </ListToolbar>

      {visible.length === 0 ? (
        <EmptyState
          title="Geen aanvragen gevonden"
          description="Pas je zoekopdracht of filter aan om meer aanvragen te zien."
          action={<Button variant="secondary" onClick={() => update(DEFAULTS)}>Filters wissen</Button>}
        />
      ) : (
        <div className={ui.group}>
          <div className={s.head}>
            <Checkbox
              label="Selecteer alle zichtbare aanvragen"
              checked={all ? true : picked.size > 0 ? "indeterminate" : false}
              onCheckedChange={toggleAll}
            />
          </div>
          {visible.map((r) => {
            const meta = [r.clientName, r.quotes.join(", "), dateFmt.format(new Date(r.createdAt))].filter(Boolean).join(" · ");
            return (
              <div key={r.id} className={s.row} data-selected={picked.has(r.id)}>
                <span className={s.pick}>
                  <Checkbox
                    aria-label={`Selecteer ${r.title}`}
                    checked={picked.has(r.id)}
                    onClick={(e) => { shift.current = e.shiftKey; }}
                    onCheckedChange={(v) => toggle(r.id, v === true)}
                  />
                </span>
                <Link href={`/aanvragen/${r.id}`} className={s.link}>
                  <div className={ui.rowMain}>
                    <span className={ui.rowTitle}>{r.title}</span>
                    <span className={ui.rowMeta}>{meta}</span>
                    {r.workTypes.length > 0 && (
                      <span className={s.tags}>
                        {r.workTypes.map((t) => <Badge key={t} size="sm">{workTypeLabel(t)}</Badge>)}
                      </span>
                    )}
                  </div>
                  <div className={s.end}>
                    <RequestStatusBadge status={r.status} />
                    <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      )}

      <BulkMoveBar count={picked.size} onClear={() => setSelected(new Set())} onMove={move} />
      <p className={s.live} role="status" aria-live="polite">{announce}</p>
    </div>
  );
}
