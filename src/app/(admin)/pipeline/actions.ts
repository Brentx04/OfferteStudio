"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { PIPELINE } from "@/lib/pipeline";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MoveResult = { ok?: true; error?: string };

// Persists a card move: its column and its sort position within that column.
export async function moveRequest(id: string, status: string, position: number): Promise<MoveResult> {
  if (!PIPELINE.some((p) => p.status === status)) return { error: "Onbekende kolom." };
  if (!Number.isFinite(position)) return { error: "Ongeldige positie." };
  if (typeof id !== "string" || !UUID.test(id)) return { error: "Ongeldige aanvraag." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const { error } = await supabase.from("requests").update({ status, position }).eq("id", id);
  if (error) return { error: "Verplaatsen is mislukt." };

  revalidatePath("/pipeline");
  revalidatePath("/aanvragen");
  return { ok: true };
}

// Moves several requests to the bottom of one column, keeping the order they are given in.
export async function moveRequests(ids: string[], status: string): Promise<{ ok?: true; error?: string; positions?: Record<string, number> }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  if (!PIPELINE.some((p) => p.status === status)) return { error: "Onbekende kolom." };
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 200 || new Set(ids).size !== ids.length || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return { error: "Ongeldige selectie." };
  }

  const { data: last, error: readError } = await supabase
    .from("requests")
    .select("position")
    .eq("status", status)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (readError) return { error: "Verplaatsen is mislukt." };
  const base = Number(last?.position ?? 0);

  const positions: Record<string, number> = {};
  const results = await Promise.all(
    ids.map((id, i) => {
      positions[id] = base + 1000 * (i + 1);
      return supabase.from("requests").update({ status, position: positions[id] }).eq("id", id).select("id");
    }),
  );
  // Keep only the moves that went through, so the caller can apply those and retry the rest.
  const moved: Record<string, number> = {};
  const failed = results.map((r, i) => (r.error || !r.data?.length ? i : -1)).filter((i) => i >= 0);
  ids.forEach((id, i) => { if (!failed.includes(i)) moved[id] = positions[id]; });

  revalidatePath("/pipeline");
  revalidatePath("/aanvragen");
  if (failed.length > 0) return { error: "Niet alle aanvragen konden verplaatst worden.", positions: moved };
  return { ok: true, positions: moved };
}
