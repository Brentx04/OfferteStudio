"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import styles from "./board.module.css";
import { PIPELINE, statusTone } from "@/lib/pipeline";
import { QuoteStatusBadge } from "@/components/ui/status-badge";
import { moveRequest } from "./actions";

export type BoardCard = {
  id: string;
  title: string;
  client: string;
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

export function Board({ cards }: { cards: BoardCard[] }) {
  const byId = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards]);
  const positions = useRef(Object.fromEntries(cards.map((c) => [c.id, c.position])));
  const [cols, setCols] = useState<Columns>(() => group(cards));
  const snapshot = useRef<Columns>(cols);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string>();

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

    positions.current[id] = position;
    const res = await moveRequest(id, status, position);
    if (res.error) {
      setError(res.error);
      setCols(snapshot.current);
    }
  }

  const active = activeId ? byId[activeId] : null;

  return (
    <div className={styles.wrap}>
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
        <div className={styles.scroller} role="region" aria-label="Pipeline" tabIndex={0}>
          {PIPELINE.map((p) => (
            <Column key={p.status} status={p.status} label={p.label} ids={cols[p.status]} byId={byId} />
          ))}
        </div>
        <DragOverlay>{active ? <CardView card={active} overlay /> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}

const dotClass: Record<string, string> = { success: styles.dotSuccess, danger: styles.dotDanger, info: styles.dotInfo, warning: styles.dotWarning, neutral: "" };

function Column({ status, label, ids, byId }: { status: string; label: string; ids: string[]; byId: Record<string, BoardCard> }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section aria-label={label} className={`${styles.column} ${isOver ? styles.columnOver : ""}`}>
      <header className={styles.columnHead}>
        <span className={`${styles.dot} ${dotClass[statusTone(status)]}`} aria-hidden="true" />
        <h2 className={styles.columnTitle}>{label}</h2>
        <Badge size="sm">{ids.length}</Badge>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={styles.list}>
          {ids.map((id) => (
            <SortableCard key={id} card={byId[id]} />
          ))}
          {ids.length === 0 && <p className={styles.empty}>Sleep een aanvraag hierheen</p>}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableCard({ card }: { card: BoardCard }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1, touchAction: "manipulation" }}
      {...attributes}
      role="group"
      {...listeners}
    >
      <CardView card={card} />
    </div>
  );
}

function CardView({ card, overlay }: { card: BoardCard; overlay?: boolean }) {
  return (
    <div className={`${styles.card} ${overlay ? styles.cardOverlay : ""}`}>
      <Link href={`/aanvragen/${card.id}`} draggable={false} className={styles.cardTitle}>
        {card.title}
      </Link>
      <span className={styles.client}>{card.client}</span>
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
