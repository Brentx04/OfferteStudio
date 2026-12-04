import { createClient } from "@/lib/supabase/server";
import styles from "./shell.module.css";

// Read-only count of unread notifications for the Inbox nav item. Renders nothing when there are none.
export async function UnreadCount() {
  const supabase = await createClient();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("read", false);
  if (!count) return null;
  return (
    <span className={styles.count} aria-label={`${count} ongelezen`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
