"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { recalcQuote } from "@/lib/calc/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAIL = "Nieuwe versie maken is mislukt.";

export type NewVersionResult = { ok: true; id: string } | { ok?: undefined; error: string };

// Copies a sent, answered or rejected quote into a new draft version for the same request.
// Prices are recalculated with the current catalogue and margins, the old version stays untouched.
export async function createNewVersion(quoteId: string): Promise<NewVersionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };
  if (!UUID.test(quoteId)) return { error: FAIL };

  const { data: src } = await supabase.from("quotes").select("*").eq("id", quoteId).maybeSingle();
  if (!src) return { error: "Offerte niet gevonden." };
  if (!["sent", "revision_requested", "rejected"].includes(src.status)) {
    return { error: "Alleen van een verstuurde, geweigerde of herziene offerte kan je een nieuwe versie maken." };
  }

  const [{ data: siblings }, { data: settings }, { data: srcLines }] = await Promise.all([
    supabase.from("quotes").select("version").eq("request_id", src.request_id),
    supabase.from("company_settings").select("quote_validity_days").maybeSingle(),
    supabase.from("quote_lines").select("*").eq("quote_id", quoteId),
  ]);
  const version = Math.max(1, ...(siblings ?? []).map((q) => Number(q.version ?? 1))) + 1;
  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + (settings?.quote_validity_days ?? 30));

  const { data: created, error } = await supabase
    .from("quotes")
    .insert({
      request_id: src.request_id,
      version,
      previous_version_id: src.id,
      kind: src.kind,
      project_id: src.project_id,
      vat_rate: src.vat_rate,
      intro_text: src.intro_text,
      terms_text: src.terms_text,
      document: src.document,
      valid_until: validUntil.toISOString().slice(0, 10),
      created_by: user.id,
      margin_materiaal: src.margin_materiaal,
      margin_arbeid: src.margin_arbeid,
      margin_onderaanneming: src.margin_onderaanneming,
      margin_materieel: src.margin_materieel,
    })
    .select("id")
    .single();
  if (error || !created) return { error: FAIL };

  const rows = srcLines ?? [];
  if (rows.length > 0) {
    const newIds = new Map<string, string>(rows.map((l) => [l.id as string, randomUUID()]));
    const copies = rows.map((l) => {
      const { id, quote_id: _quoteId, parent_line_id, ...rest } = l;
      void _quoteId;
      return {
        ...rest,
        id: newIds.get(id as string),
        quote_id: created.id,
        parent_line_id: parent_line_id ? (newIds.get(parent_line_id as string) ?? null) : null,
      };
    });
    // One statement: the self-referencing parent keys are checked at the end of it.
    const { error: linesError } = await supabase.from("quote_lines").insert(copies);
    if (linesError) {
      await supabase.from("quotes").delete().eq("id", created.id);
      return { error: FAIL };
    }
    await recalcQuote(supabase, created.id);
  }

  await supabase.from("requests").update({ status: "offerte_op_te_maken" }).eq("id", src.request_id);

  revalidatePath("/aanvragen");
  revalidatePath(`/aanvragen/${src.request_id}`);
  revalidatePath("/pipeline");
  return { ok: true, id: created.id };
}
