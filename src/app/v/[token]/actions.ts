"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { projectNumber } from "@/lib/progress";
import { notifyAdmin } from "@/lib/notify";

export type ApprovalResult = { ok?: true; error?: string };

// The public token is the only credential here. Every action moves the statement forward from
// "ingediend" in one atomic update, so double clicks and replays cannot act twice.

// A public_token is two uuids without dashes: 64 lowercase hex characters.
const TOKEN = /^[a-f0-9]{64}$/;

export async function approveStatement(token: string): Promise<ApprovalResult> {
  if (typeof token !== "string" || !TOKEN.test(token)) return { error: "Vorderingsstaat niet gevonden." };
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("progress_statements")
    .update({ status: "goedgekeurd", approved_at: new Date().toISOString(), approval_method: "browserlink", approval_note: null })
    .eq("public_token", token)
    .eq("status", "ingediend")
    .select("id, number, projects(number, created_at, request_id)");
  if (error) return { error: "Goedkeuren is mislukt. Probeer het later opnieuw." };
  if (!data?.length) return { error: "Deze vorderingsstaat is al beantwoord." };
  await notify(supabase, data[0], "statement_approved", "goedgekeurd");
  return { ok: true };
}

export async function rejectStatement(token: string, note: string): Promise<ApprovalResult> {
  if (typeof token !== "string" || !TOKEN.test(token)) return { error: "Vorderingsstaat niet gevonden." };
  const text = typeof note === "string" ? note.trim() : "";
  if (!text) return { error: "Schrijf eerst een opmerking, zodat we weten wat er aangepast moet worden." };
  if (text.length > 4000) return { error: "Uw opmerking is te lang (maximaal 4000 tekens)." };

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("progress_statements")
    .update({ status: "afgekeurd", approval_note: text })
    .eq("public_token", token)
    .eq("status", "ingediend")
    .select("id, number, projects(number, created_at, request_id)");
  if (error) return { error: "Afkeuren is mislukt. Probeer het later opnieuw." };
  if (!data?.length) return { error: "Deze vorderingsstaat is al beantwoord." };
  await notify(supabase, data[0], "statement_rejected", "afgekeurd", text);
  return { ok: true };
}

type Decided = { number: number; projects: { number: number; created_at: string; request_id: string } | { number: number; created_at: string; request_id: string }[] | null };

// Admin notification: in the inbox, plus a mail to ADMIN_NOTIFY_EMAIL when that is set.
// notifyAdmin never throws, so a failure here never blocks the client.
async function notify(supabase: ReturnType<typeof createAdminClient>, st: Decided, type: string, verb: string, body?: string) {
  const project = Array.isArray(st.projects) ? st.projects[0] : st.projects;
  if (!project) return;
  const label = projectNumber(project.number, project.created_at);
  await notifyAdmin(supabase, {
    type,
    title: `Vorderingsstaat ${st.number} van ${label} ${verb}`,
    body: body ?? null,
    requestId: project.request_id,
    requestTitle: label,
  });
}
