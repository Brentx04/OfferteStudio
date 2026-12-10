"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import { BulkMoveBar } from "@/components/ui/bulk-move-bar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { matchesQuery } from "@/lib/search";
import styles from "./board.module.css";
import { PIPELINE, statusLabel, statusTone, type PipelineStatus } from "@/lib/pipeline";
import { QuoteStatusBadge } from "@/components/ui/status-badge";
import { moveRequest, moveRequests } from "./actions";

export type BoardCard = {
  id: string;
  title: string;
  client: string;
  workTypes: string[];
  status: string;
  position: number;
  quote: { number: string; status: string; total: string } | null;
  createdAt: string;
};

type Columns = Record<string, string[]>;

const group = (cards: BoardCard[]): Columns => {
  const cols: Columns = Object.fromEntries(PIPELINE.map((p) => [p.status, [] as string[]]));
  [...cards].sort((a, b) => a.position - b.position).forEach((c) => (cols[c.status] ?? cols[PIPELINE[0].status]).push(c.id));
  return cols;
};

// Re-syncs local columns with fresh server data: drops removed requests, adds new ones by position.
const syncCols = (cols: Columns, cards: BoardCard[]): Columns => {
  const known = new Map(cards.map((c) => [c.id, c]));
  const placed = new Set(Object.values(cols).flat());
  const next: Columns = {};
  for (const k of Object.keys(cols)) next[k] = cols[k].filter((id) => known.has(id));
  const added = cards.filter((c) => !placed.has(c.id));
  for (const c of added) (next[c.status] ?? next[PIPELINE[0].status]).push(c.id);
  if (added.length > 0) {
    for (const k of new Set(added.map((c) => (next[c.status] ? c.status : PIPELINE[0].status)))) {
      next[k] = [...next[k]].sort((a, b) => (known.get(a)?.position ?? 0) - (known.get(b)?.position ?? 0));
    }
  }
  return next;
};

export function Board({ cards }: { cards: BoardCard[] }) {
  const byId = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards]);
  const positions = useRef(Object.fromEntries(cards.map((c) => [c.id, c.position])));
  const [cols, setCols] = useState<Columns>(() => group(cards));
  const snapshot = useRef<Columns>(cols);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [announce, setAnnounce] = useState("");
  const [moving, setMoving] = useState(false);
  const [prevCards, setPrevCards] = useState(cards);
  if (cards !== prevCards) {
    setPrevCards(cards);
    setCols(syncCols(cols, cards));
  }
  useEffect(() => {
    for (const c of cards) positions.current[c.id] = c.position;
  }, [cards]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const lastClicked = useRef<{ col: string; id: string } | null>(null);
  const searching = query.trim() !== "";

  // Columns as shown: while searching only matching cards remain.
  const visible = useMemo<Columns>(() => {
    if (!searching) return cols;
    const out: Columns = {};
    for (const k of Object.keys(cols)) out[k] = cols[k].filter((id) => matchesQuery(query, [byId[id]?.client, byId[id]?.title, byId[id]?.quote?.number, ...(byId[id]?.workTypes ?? [])]));
    return out;
  }, [cols, byId, query, searching]);
  const matchCount = PIPELINE.reduce((n, p) => n + visible[p.status].length, 0);
  // Selected cards that are on screen, in board order. Hidden selections are left out of count and move.
  const selectedIds = PIPELINE.flatMap((p) => visible[p.status].filter((id) => selected.has(id)));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const columnOf = (id: string, c: Columns = cols) => (id in c ? id : Object.keys(c).find((k) => c[k].includes(id)));

  function onDragStart(e: DragStartEvent) {
    snapshot.current = cols;
    setActiveId(String(e.active.id));
    setError(undefined);
  }

  // While dragging over another column the card joins it, so the list opens a gap for it.
  function onDragOver(e: DragOverEvent) {
    const { active, over } = e;
    if (!over) return;
    const from = columnOf(String(active.id));
    const to = columnOf(String(over.id));
    if (!from || !to || from === to) return;
    setCols((c) => {
      const overIndex = c[to].indexOf(String(over.id));
      const at = overIndex >= 0 ? overIndex : c[to].length;
      return {
        ...c,
        [from]: c[from].filter((x) => x !== String(active.id)),
        [to]: [...c[to].slice(0, at), String(active.id), ...c[to].slice(at)],
      };
    });
  }

  async function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id);
    setActiveId(null);
    const { over } = e;
    if (!over) return setCols(snapshot.current);

    let next = cols;
    const col = columnOf(id);
    const overCol = columnOf(String(over.id));
    if (col && overCol && col === overCol) {
      const from = cols[col].indexOf(id);
      const to = cols[col].indexOf(String(over.id));
      if (to >= 0 && from !== to) next = { ...cols, [col]: arrayMove(cols[col], from, to) };
    }
    setCols(next);

    const status = columnOf(id, next)!;
    const list = next[status];
    const i = list.indexOf(id);
    const prev = i > 0 ? positions.current[list[i - 1]] : undefined;
    const after = i < list.length - 1 ? positions.current[list[i + 1]] : undefined;
    const position =
      prev !== undefined && after !== undefined ? (prev + after) / 2 : prev !== undefined ? prev + 1000 : after !== undefined ? after - 1000 : 1000;

    const unchanged = snapshot.current[status]?.indexOf(id) === i && snapshot.current[status]?.length === list.length;
    if (unchanged) return;

    const oldPosition = positions.current[id];
    positions.current[id] = position;
    const res = await moveRequest(id, status, position);
    if (res.error) {
      setError(res.error);
      positions.current[id] = oldPosition;
      setCols(snapshot.current);
    }
  }

  // A changed query drops selections that are no longer on screen.
  function changeQuery(q: string) {
    setQuery(q);
    const blank = q.trim() === "";
    setSelected((prev) => {
      if (prev.size === 0 || blank) return prev;
      const keep = new Set([...prev].filter((id) => matchesQuery(q, [byId[id]?.client, byId[id]?.title, byId[id]?.quote?.number, ...(byId[id]?.workTypes ?? [])])));
      return keep.size === prev.size ? prev : keep;
    });
  }

  function toggleCard(col: string, id: string, checked: boolean, shift: boolean) {
    const list = visible[col];
    const last = lastClicked.current;
    const a = shift && last && last.col === col ? list.indexOf(last.id) : -1;
    const b = list.indexOf(id);
    const ids = a >= 0 && b >= 0 ? list.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((x) => (checked ? next.add(x) : next.delete(x)));
      return next;
    });
    lastClicked.current = { col, id };
  }

  function toggleColumn(col: string) {
    const list = visible[col];
    const all = list.length > 0 && list.every((id) => selected.has(id));
    setSelected((prev) => {
      const next = new Set(prev);
      list.forEach((x) => (all ? next.delete(x) : next.add(x)));
      return next;
    });
  }

  async function moveSelected(status: PipelineStatus): Promise<{ error?: string }> {
    setMoving(true);
    try {
      const res = await moveRequests(selectedIds, status);
      // On a partial failure the moves that went through are still applied; the rest stays selected.
      const movedIds = selectedIds.filter((id) => res.positions && id in res.positions);
      if (movedIds.length > 0 && res.positions) {
        const moved = new Set(movedIds);
        Object.assign(positions.current, res.positions);
        setCols((c) => {
          const next: Columns = {};
          for (const k of Object.keys(c)) next[k] = c[k].filter((id) => !moved.has(id));
          next[status] = [...next[status], ...movedIds];
          return next;
        });
        setSelected((prev) => new Set([...prev].filter((id) => !moved.has(id))));
        lastClicked.current = null;
        setAnnounce(`${movedIds.length === 1 ? "1 aanvraag" : `${movedIds.length} aanvragen`} verplaatst naar ${statusLabel(status)}`);
      }
      if (res.error || !res.positions) return { error: res.error ?? "Verplaatsen is mislukt." };
      return {};
    } finally {
      setMoving(false);
    }
  }

  const active = activeId ? byId[activeId] : null;

  return (
    <div
      className={styles.wrap}
      onKeyDown={(e) => {
        // Esc clears the selection, except while dragging (dnd cancels the drag) or typing in the search field.
        if (e.key === "Escape" && !e.defaultPrevented && selected.size > 0 && !activeId && !moving && !(e.target instanceof HTMLInputElement)) setSelected(new Set());
      }}
    >
      <ListToolbar count={searching ? (matchCount === 1 ? "1 aanvraag gevonden" : `${matchCount} aanvragen gevonden`) : undefined}>
        <SearchField label="Zoek in pipeline" placeholder="Klant, titel, soort werk of offertenummer" value={query} onValueChange={changeQuery} />
      </ListToolbar>
      {searching && <p className={styles.hint}>Slepen kan weer zodra de zoekopdracht leeg is. Selecteer aanvragen om ze te verplaatsen.</p>}
      <p className={styles.srOnly} aria-live="polite">{announce}</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <DndContext
        id="pipeline"
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => { setActiveId(null); setCols(snapshot.current); }}
      >
        {searching && matchCount === 0 ? (
          <EmptyState
            title="Geen aanvragen gevonden"
            description="Probeer een andere klant, titel of offertenummer."
            action={<Button variant="secondary" onClick={() => changeQuery("")}>Zoekopdracht wissen</Button>}
          />
        ) : (
          <div className={styles.scroller} role="region" aria-label="Pipeline" tabIndex={0}>
            {PIPELINE.map((p) => (
              <Column
                key={p.status}
                status={p.status}
                label={p.label}
                ids={visible[p.status]}
                byId={byId}
                selected={selected}
                searching={searching}
                onToggleCard={toggleCard}
                onToggleAll={toggleColumn}
              />
            ))}
          </div>
        )}
        <DragOverlay>{active ? <CardView card={active} overlay /> : null}</DragOverlay>
      </DndContext>
      <BulkMoveBar count={selectedIds.length} onClear={() => { if (!moving) setSelected(new Set()); }} onMove={moveSelected} />
    </div>
  );
}

// Space and Enter on a checkbox must not start a drag; Escape still bubbles up to clear the selection.
const stopPickKey = (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") e.stopPropagation(); };

const dotClass: Record<string, string> = { success: styles.dotSuccess, danger: styles.dotDanger, info: styles.dotInfo, warning: styles.dotWarning, neutral: "" };

type ColumnProps = {
  status: string;
  label: string;
  ids: string[];
  byId: Record<string, BoardCard>;
  selected: Set<string>;
  searching: boolean;
  onToggleCard: (col: string, id: string, checked: boolean, shift: boolean) => void;
  onToggleAll: (col: string) => void;
};

function Column({ status, label, ids, byId, selected, searching, onToggleCard, onToggleAll }: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const count = ids.filter((id) => selected.has(id)).length;
  const all = ids.length > 0 && count === ids.length;
  return (
    <section aria-label={label} className={`${styles.column} ${isOver ? styles.columnOver : ""} ${searching && ids.length === 0 ? styles.columnNoHit : ""}`}>
      <header className={styles.columnHead}>
        <span className={styles.pick} onPointerDown={(e) => e.stopPropagation()} onKeyDown={stopPickKey}>
          <Checkbox
            aria-label={`Selecteer alle aanvragen in ${label}`}
            checked={all ? true : count > 0 ? "indeterminate" : false}
            disabled={ids.length === 0}
            onCheckedChange={() => onToggleAll(status)}
          />
        </span>
        <span className={`${styles.dot} ${dotClass[statusTone(status)]}`} aria-hidden="true" />
        <h2 className={styles.columnTitle}>{label}</h2>
        <Badge size="sm">{ids.length}</Badge>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={styles.list}>
          {ids.map((id) => (
            <SortableCard key={id} card={byId[id]} col={status} selected={selected.has(id)} dragDisabled={searching} onToggle={onToggleCard} />
          ))}
          {ids.length === 0 && <p className={styles.empty}>{searching ? "Geen resultaten" : "Sleep een aanvraag hierheen"}</p>}
        </div>
      </SortableContext>
    </section>
  );
}

type SortableCardProps = {
  card: BoardCard;
  col: string;
  selected: boolean;
  dragDisabled: boolean;
  onToggle: (col: string, id: string, checked: boolean, shift: boolean) => void;
};

function SortableCard({ card, col, selected, dragDisabled, onToggle }: SortableCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id, disabled: dragDisabled });
  // The click carries the shift key; Radix reports only the new checked state afterwards.
  const shift = useRef(false);
  const pick = (
    // Stopping pointer and key events here keeps a click or space on the checkbox from starting a drag.
    <span className={styles.pick} onPointerDown={(e) => e.stopPropagation()} onKeyDown={stopPickKey}>
      <Checkbox
        aria-label={`Selecteer ${card.title}`}
        checked={selected}
        onClick={(e) => { shift.current = e.shiftKey; }}
        onCheckedChange={(v) => onToggle(col, card.id, v === true, shift.current)}
      />
    </span>
  );
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1, touchAction: "manipulation" }}
      {...attributes}
      role="group"
      {...listeners}
    >
      <CardView card={card} pick={pick} selected={selected} still={dragDisabled} />
    </div>
  );
}

function CardView({ card, overlay, pick, selected, still }: { card: BoardCard; overlay?: boolean; pick?: ReactNode; selected?: boolean; still?: boolean }) {
  return (
    <div className={`${styles.card} ${overlay ? styles.cardOverlay : ""} ${selected ? styles.cardSelected : ""} ${still ? styles.cardStill : ""}`}>
      <div className={styles.cardTop}>
        <Link href={`/aanvragen/${card.id}`} draggable={false} className={styles.cardTitle}>
          {card.title}
        </Link>
        {pick}
      </div>
      <span className={styles.client}>{card.client}</span>
      {card.workTypes.length > 0 && <span className={styles.types}>{card.workTypes.join(" · ")}</span>}
      <div className={styles.quoteRow}>
        {card.quote ? (
          <>
            <span className={styles.quoteInfo}>
              <span className={styles.total}>{card.quote.total}</span>
              <span className={styles.quoteNr}>{card.quote.number}</span>
            </span>
            <QuoteStatusBadge size="sm" status={card.quote.status} />
          </>
        ) : (
          <span className={styles.noQuote}>Nog geen offerte</span>
        )}
      </div>
      <Age createdAt={card.createdAt} />
    </div>
  );
}

const noopSubscribe = () => () => {};

// The age depends on the clock, so it is only computed in the browser (server snapshot is null).
// This keeps the server render deterministic, which Next's prerendering requires.
function Age({ createdAt }: { createdAt: string }) {
  const days = useSyncExternalStore(
    noopSubscribe,
    () => Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000),
    () => null,
  );
  return (
    <span className={styles.age}>
      {days === null ? " " : days <= 0 ? "Vandaag" : `${days} d geleden`}
    </span>
  );
}
