"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ReadResult = { ok?: true; error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAILED: ReadResult = { error: "Markeren als gelezen is mislukt." };

async function signedIn() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? supabase : null;
}

// Marks every notification and message of one request as read.
export async function markRequestRead(requestId: string): Promise<ReadResult> {
  const supabase = await signedIn();
  if (!supabase) return { error: "Je bent niet ingelogd." };
  if (typeof requestId !== "string" || !UUID.test(requestId)) return { error: "Ongeldige aanvraag." };

  const notes = await supabase.from("notifications").update({ read: true }).eq("request_id", requestId);
  if (notes.error) return FAILED;
  const quotes = await supabase.from("quotes").select("id").eq("request_id", requestId);
  if (quotes.error) return FAILED;
  const ids = (quotes.data ?? []).map((q) => q.id);
  if (ids.length > 0) {
    const msgs = await supabase.from("messages").update({ read: true }).in("quote_id", ids);
    if (msgs.error) return FAILED;
  }
  revalidatePath("/inbox");
  return { ok: true };
}

export async function markAllRead(): Promise<ReadResult> {
  const supabase = await signedIn();
  if (!supabase) return { error: "Je bent niet ingelogd." };

  const notes = await supabase.from("notifications").update({ read: true }).eq("read", false);
  if (notes.error) return FAILED;
  const msgs = await supabase.from("messages").update({ read: true }).eq("read", false);
  if (msgs.error) return FAILED;
  revalidatePath("/inbox");
  return { ok: true };
}
