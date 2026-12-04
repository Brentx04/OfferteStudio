"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function markRead(notificationId: string) {
  const supabase = await createClient();
  const { data: n } = await supabase.from("notifications").update({ read: true }).eq("id", notificationId).select("quote_id").maybeSingle();
  // The questions of that quote count as read together with the notification.
  if (n?.quote_id) await supabase.from("messages").update({ read: true }).eq("quote_id", n.quote_id);
  revalidatePath("/inbox");
}

export async function markAllRead() {
  const supabase = await createClient();
  await supabase.from("notifications").update({ read: true }).eq("read", false);
  await supabase.from("messages").update({ read: true }).eq("read", false);
  revalidatePath("/inbox");
}
