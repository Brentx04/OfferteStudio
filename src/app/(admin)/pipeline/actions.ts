"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { PIPELINE } from "@/lib/pipeline";

export type MoveResult = { ok?: true; error?: string };

// Persists a card move: its column and its sort position within that column.
export async function moveRequest(id: string, status: string, position: number): Promise<MoveResult> {
  if (!PIPELINE.some((p) => p.status === status)) return { error: "Onbekende kolom." };
  if (!Number.isFinite(position)) return { error: "Ongeldige positie." };

  const supabase = await createClient();
  const { error } = await supabase.from("requests").update({ status, position }).eq("id", id);
  if (error) return { error: "Verplaatsen is mislukt." };

  revalidatePath("/pipeline");
  revalidatePath("/aanvragen");
  return { ok: true };
}
