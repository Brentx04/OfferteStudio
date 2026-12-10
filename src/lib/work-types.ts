// Types of work a request can cover. Mirrors the quote form on the client's website and the Postgres enum public.work_type.
export const WORK_TYPES = [
  { value: "elektriciteit", label: "Elektriciteit" },
  { value: "verwarming", label: "Verwarming" },
  { value: "sanitair", label: "Sanitair" },
  { value: "airco_warmtepompen", label: "Airco en warmtepompen" },
  { value: "ventilatie", label: "Ventilatie" },
  { value: "zonnepanelen", label: "Zonnepanelen" },
  { value: "andere", label: "Andere" },
] as const;

export type WorkType = (typeof WORK_TYPES)[number]["value"];

const LABELS: Record<string, string> = Object.fromEntries(WORK_TYPES.map((t) => [t.value, t.label]));

export const workTypeLabel = (v: string): string => LABELS[v] ?? v;

// Keeps only known values, once each, in the canonical order of WORK_TYPES.
export function parseWorkTypes(values: string[]): WorkType[] {
  const set = new Set(values);
  return WORK_TYPES.filter((t) => set.has(t.value)).map((t) => t.value);
}

// True when a Supabase error says the work_types column does not exist yet
// (migration 20261209120000 not applied). Callers then fall back to a query without it.
export const isMissingWorkTypes = (error: { code?: string; message?: string } | null | undefined) =>
  !!error && (error.code === "42703" || error.code === "PGRST204" || /work_types/.test(error.message ?? ""));
