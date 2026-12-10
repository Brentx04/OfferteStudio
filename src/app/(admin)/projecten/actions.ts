"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCompany } from "@/lib/company";
import { round2 } from "@/lib/money";
import {
  buildStatementLines,
  cumulativeByQuoteLine,
  invoiceLinesFromStatement,
  linkQuoteToProject,
  monthStart,
  type QuoteLineSource,
} from "@/lib/progress";

export type Result = { ok?: true; error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = "dossiers";
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_QTY = 1_000_000_000;
const NOT_LOGGED_IN = "Je bent niet ingelogd.";

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? supabase : null;
}

function safeName(name: string) {
  const cleaned = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(-120);
  return cleaned || "bestand";
}

function refresh(projectId: string, statementId?: string) {
  revalidatePath("/projecten");
  revalidatePath(`/projecten/${projectId}`);
  if (statementId) revalidatePath(`/projecten/${projectId}/vorderingsstaten/${statementId}`);
  revalidatePath("/facturen");
}

// ---------- project ----------

export async function createProjectFromQuote(quoteId: string): Promise<Result & { id?: string }> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(quoteId)) return { error: "Offerte niet gevonden." };

  const { data: quote } = await supabase
    .from("quotes")
    .select("id, status, request_id, requests(title)")
    .eq("id", quoteId)
    .maybeSingle();
  if (!quote) return { error: "Offerte niet gevonden." };
  if (quote.status !== "approved") return { error: "Alleen een goedgekeurde offerte kan in een project." };

  const req = quote.requests as unknown as { title: string } | { title: string }[] | null;
  const title = (Array.isArray(req) ? req[0]?.title : req?.title) ?? "Project";
  const res = await linkQuoteToProject(supabase, { id: quote.id, request_id: quote.request_id, title });
  if (res.error || !res.projectId) return { error: res.error ?? "Project aanmaken is mislukt." };

  refresh(res.projectId);
  return { ok: true, id: res.projectId };
}

// ---------- vorderingsstaat ----------

export async function createStatement(projectId: string, kind: string, period: string): Promise<Result & { id?: string }> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(projectId) || (kind !== "meetstaat" && kind !== "meerwerk")) return { error: "Vorderingsstaat aanmaken is mislukt." };
  const start = monthStart(period);
  if (!start) return { error: "Kies een geldige maand." };

  const { data: project } = await supabase.from("projects").select("id, base_quote_id").eq("id", projectId).maybeSingle();
  if (!project) return { error: "Project niet gevonden." };

  // Source quotes: the base quote for a meetstaat, the approved meerwerk quotes for meerwerk.
  let quotesQuery = supabase.from("quotes").select("id, number, quote_lines(id, name, unit, quantity, unit_price, line_type, position_code, position)").order("number");
  if (kind === "meetstaat") {
    if (!project.base_quote_id) return { error: "Dit project heeft geen basisofferte." };
    quotesQuery = quotesQuery.eq("id", project.base_quote_id);
  } else {
    quotesQuery = quotesQuery.eq("project_id", projectId).eq("kind", "meerwerk").eq("status", "approved");
  }
  const { data: quotes } = await quotesQuery;
  if (!quotes || quotes.length === 0) {
    return { error: kind === "meetstaat" ? "De basisofferte is niet gevonden." : "Dit project heeft nog geen goedgekeurde meerwerkofferte." };
  }

  const sources: QuoteLineSource[] = quotes.flatMap((q) =>
    [...((q.quote_lines as unknown as (QuoteLineSource & { position: number })[]) ?? [])].sort((a, b) => a.position - b.position),
  );

  // One open statement per kind: finish the previous one first, so previous quantities are final.
  const { data: earlier } = await supabase.from("progress_statements").select("id, number, status").eq("project_id", projectId).eq("kind", kind);
  const open = (earlier ?? []).find((s) => s.status === "concept" || s.status === "ingediend");
  if (open) return { error: `Rond eerst vorderingsstaat ${open.number} af.` };
  // Only approved statements count towards the cumulative quantities.
  const countedIds = (earlier ?? []).filter((s) => s.status === "goedgekeurd").map((s) => s.id);
  const nextNumber = (earlier ?? []).reduce((max, s) => Math.max(max, s.number), 0) + 1;

  let previous = new Map<string, number>();
  if (countedIds.length > 0) {
    const { data: prevLines } = await supabase.from("progress_lines").select("quote_line_id, current_qty").in("statement_id", countedIds);
    previous = cumulativeByQuoteLine(prevLines ?? []);
  }

  const lines = buildStatementLines(sources, previous);
  if (lines.length === 0) return { error: "Er zijn geen offertelijnen met een hoeveelheid en een prijs." };

  const { data: statement, error } = await supabase
    .from("progress_statements")
    .insert({ project_id: projectId, number: nextNumber, kind, period: start })
    .select("id")
    .single();
  if (error || !statement) return { error: "Vorderingsstaat aanmaken is mislukt. Probeer het opnieuw." };

  const { error: linesError } = await supabase.from("progress_lines").insert(lines.map((l) => ({ ...l, statement_id: statement.id })));
  if (linesError) {
    await supabase.from("progress_statements").delete().eq("id", statement.id);
    return { error: "De regels van de vorderingsstaat konden niet aangemaakt worden." };
  }

  refresh(projectId);
  return { ok: true, id: statement.id };
}

type Statement = { id: string; project_id: string; status: string };

async function loadStatement(supabase: NonNullable<Awaited<ReturnType<typeof authed>>>, id: string): Promise<Statement | null> {
  if (!UUID.test(id)) return null;
  const { data } = await supabase.from("progress_statements").select("id, project_id, status").eq("id", id).maybeSingle();
  return data ?? null;
}

// Previous quantities come from approved statements of the same kind with a lower number. Recomputed
// before a concept is submitted or approved, in case earlier statements changed in the meantime.
async function refreshPrevious(supabase: NonNullable<Awaited<ReturnType<typeof authed>>>, statementId: string) {
  const { data: st } = await supabase.from("progress_statements").select("project_id, kind, number, status").eq("id", statementId).maybeSingle();
  if (!st || st.status !== "concept") return;
  const { data: done } = await supabase
    .from("progress_statements")
    .select("id")
    .eq("project_id", st.project_id)
    .eq("kind", st.kind)
    .eq("status", "goedgekeurd")
    .lt("number", st.number);
  const ids = (done ?? []).map((s) => s.id);
  const previous = ids.length
    ? cumulativeByQuoteLine((await supabase.from("progress_lines").select("quote_line_id, current_qty").in("statement_id", ids)).data ?? [])
    : new Map<string, number>();
  const { data: lines } = await supabase.from("progress_lines").select("id, quote_line_id, previous_qty").eq("statement_id", statementId);
  await Promise.all(
    (lines ?? [])
      .filter((l) => l.quote_line_id && Number(l.previous_qty) !== (previous.get(l.quote_line_id) ?? 0))
      .map((l) => supabase.from("progress_lines").update({ previous_qty: previous.get(l.quote_line_id as string) ?? 0 }).eq("id", l.id)),
  );
}

async function hasProgress(supabase: NonNullable<Awaited<ReturnType<typeof authed>>>, id: string) {
  const { data } = await supabase.from("progress_lines").select("id").eq("statement_id", id).gt("current_qty", 0).limit(1);
  return !!data?.length;
}

export async function saveStatementLines(statementId: string, entries: { id: string; current_qty: number }[]): Promise<Result> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  const statement = await loadStatement(supabase, statementId);
  if (!statement) return { error: "Vorderingsstaat niet gevonden." };
  if (statement.status !== "concept") return { error: "Deze vorderingsstaat kan niet meer aangepast worden." };
  if (!Array.isArray(entries) || entries.length > 5000) return { error: "Opslaan is mislukt." };
  for (const e of entries) {
    if (!UUID.test(e.id) || !Number.isFinite(e.current_qty) || e.current_qty < 0 || e.current_qty > MAX_QTY) {
      return { error: "Controleer de ingevulde hoeveelheden." };
    }
  }

  const results = await Promise.all(
    entries.map((e) =>
      supabase
        .from("progress_lines")
        .update({ current_qty: Math.round(e.current_qty * 1000) / 1000 })
        .eq("id", e.id)
        .eq("statement_id", statementId),
    ),
  );
  if (results.some((r) => r.error)) return { error: "Opslaan is mislukt." };

  refresh(statement.project_id, statementId);
  return { ok: true };
}

export async function submitStatement(statementId: string): Promise<Result> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  const statement = await loadStatement(supabase, statementId);
  if (!statement) return { error: "Vorderingsstaat niet gevonden." };
  if (!(await hasProgress(supabase, statementId))) return { error: "Vul eerst minstens één huidige hoeveelheid in." };
  await refreshPrevious(supabase, statementId);

  const { data, error } = await supabase
    .from("progress_statements")
    .update({ status: "ingediend", submitted_at: new Date().toISOString(), approval_note: null })
    .eq("id", statementId)
    .eq("status", "concept")
    .select("id");
  if (error) return { error: "Indienen is mislukt." };
  if (!data?.length) return { error: "Deze vorderingsstaat is al ingediend." };

  refresh(statement.project_id, statementId);
  return { ok: true };
}

// Back to concept after a rejection, or to withdraw a submission that nobody answered yet.
export async function reopenStatement(statementId: string): Promise<Result> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  const statement = await loadStatement(supabase, statementId);
  if (!statement) return { error: "Vorderingsstaat niet gevonden." };

  const { data, error } = await supabase
    .from("progress_statements")
    .update({ status: "concept", submitted_at: null })
    .eq("id", statementId)
    .in("status", ["ingediend", "afgekeurd"])
    .select("id");
  if (error) return { error: "Opslaan is mislukt." };
  if (!data?.length) return { error: "Deze vorderingsstaat kan niet meer geopend worden." };

  refresh(statement.project_id, statementId);
  return { ok: true };
}

export async function deleteStatement(statementId: string): Promise<Result & { projectId?: string }> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  const statement = await loadStatement(supabase, statementId);
  if (!statement) return { error: "Vorderingsstaat niet gevonden." };

  const { data, error } = await supabase.from("progress_statements").delete().eq("id", statementId).eq("status", "concept").select("id");
  if (error) return { error: "Verwijderen is mislukt." };
  if (!data?.length) return { error: "Alleen een concept kan verwijderd worden." };

  refresh(statement.project_id);
  return { ok: true, projectId: statement.project_id };
}

// ---------- goedkeuring via upload ----------

export type ApprovalUpload = { path: string; token: string } | { error: string };

async function requestIdOf(supabase: NonNullable<Awaited<ReturnType<typeof authed>>>, projectId: string) {
  const { data } = await supabase.from("projects").select("request_id").eq("id", projectId).maybeSingle();
  return data?.request_id ?? null;
}

export async function createApprovalUploadUrl(statementId: string, fileName: string): Promise<ApprovalUpload> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (typeof fileName !== "string" || !fileName.trim()) return { error: "Uploaden is mislukt." };
  const statement = await loadStatement(supabase, statementId);
  if (!statement) return { error: "Vorderingsstaat niet gevonden." };
  if (statement.status !== "concept" && statement.status !== "ingediend") return { error: "Deze vorderingsstaat kan niet meer goedgekeurd worden." };
  const requestId = await requestIdOf(supabase, statement.project_id);
  if (!requestId) return { error: "Project niet gevonden." };

  const path = `${requestId}/${crypto.randomUUID()}-${safeName(fileName)}`;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Uploaden is mislukt. Probeer het opnieuw." };
  return { path: data.path, token: data.token };
}

export async function approveByUpload(
  statementId: string,
  input: { path: string; fileName: string; sizeBytes: number; contentType: string | null },
): Promise<Result> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  const statement = await loadStatement(supabase, statementId);
  if (!statement) return { error: "Vorderingsstaat niet gevonden." };
  const requestId = await requestIdOf(supabase, statement.project_id);
  if (!requestId) return { error: "Project niet gevonden." };

  const path = String(input.path ?? "");
  if (!path.startsWith(`${requestId}/`) || path.includes("..")) return { error: "Document opslaan is mislukt." };
  // Never remove an object that a document row already points at.
  const discard = async () => {
    const { data: registered } = await supabase.from("request_documents").select("id").eq("storage_path", path).maybeSingle();
    if (!registered) await supabase.storage.from(BUCKET).remove([path]);
  };

  const size = Number(input.sizeBytes);
  if (!Number.isFinite(size) || size < 0) { await discard(); return { error: "Document opslaan is mislukt." }; }
  if (size > MAX_BYTES) { await discard(); return { error: "Dit bestand is groter dan 50 MB. Kies een kleiner bestand." }; }
  if (statement.status !== "concept" && statement.status !== "ingediend") { await discard(); return { error: "Deze vorderingsstaat kan niet meer goedgekeurd worden." }; }
  if (!(await hasProgress(supabase, statementId))) { await discard(); return { error: "Vul eerst minstens één huidige hoeveelheid in." }; }
  await refreshPrevious(supabase, statementId);

  const { data: doc, error } = await supabase
    .from("request_documents")
    .insert({
      request_id: requestId,
      kind: "ander",
      file_name: String(input.fileName).slice(0, 255),
      storage_path: path,
      size_bytes: size,
      content_type: input.contentType,
    })
    .select("id")
    .single();
  if (error || !doc) { await discard(); return { error: "Document opslaan is mislukt." }; }

  const { data: moved } = await supabase
    .from("progress_statements")
    .update({
      status: "goedgekeurd",
      approved_at: new Date().toISOString(),
      approval_method: "upload",
      approval_document_id: doc.id,
    })
    .eq("id", statementId)
    .in("status", ["concept", "ingediend"])
    .select("id");
  if (!moved?.length) {
    await supabase.from("request_documents").delete().eq("id", doc.id);
    await discard();
    return { error: "Deze vorderingsstaat kan niet meer goedgekeurd worden." };
  }

  refresh(statement.project_id, statementId);
  revalidatePath(`/aanvragen/${requestId}`);
  return { ok: true };
}

export async function getApprovalDocumentUrl(statementId: string): Promise<{ url: string } | { error: string }> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(statementId)) return { error: "Downloaden is mislukt." };
  const { data: st } = await supabase.from("progress_statements").select("approval_document_id").eq("id", statementId).maybeSingle();
  if (!st?.approval_document_id) return { error: "Er is geen goedgekeurd document." };
  const { data: doc } = await supabase.from("request_documents").select("storage_path, file_name").eq("id", st.approval_document_id).maybeSingle();
  if (!doc) return { error: "Dit document bestaat niet meer." };
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(doc.storage_path, 60, { download: doc.file_name });
  if (error || !data) return { error: "Downloaden is mislukt." };
  return { url: data.signedUrl };
}

// ---------- factuur ----------

export async function createInvoiceFromStatement(statementId: string): Promise<Result & { id?: string }> {
  const supabase = await authed();
  if (!supabase) return { error: NOT_LOGGED_IN };
  if (!UUID.test(statementId)) return { error: "Vorderingsstaat niet gevonden." };

  const { data: st } = await supabase
    .from("progress_statements")
    .select("id, project_id, status, projects(base_quote_id)")
    .eq("id", statementId)
    .maybeSingle();
  if (!st) return { error: "Vorderingsstaat niet gevonden." };
  if (st.status !== "goedgekeurd") return { error: "Een factuur kan pas na goedkeuring van de vorderingsstaat." };

  const { data: existing } = await supabase.from("invoices").select("id").eq("progress_statement_id", statementId).maybeSingle();
  if (existing) return { ok: true, id: existing.id };

  const project = st.projects as unknown as { base_quote_id: string | null } | { base_quote_id: string | null }[] | null;
  const baseQuoteId = (Array.isArray(project) ? project[0] : project)?.base_quote_id ?? null;
  let vatRate: number;
  if (baseQuoteId) {
    const { data: base } = await supabase.from("quotes").select("vat_rate").eq("id", baseQuoteId).maybeSingle();
    vatRate = Number(base?.vat_rate ?? (await getCompany()).default_vat_rate);
  } else {
    vatRate = (await getCompany()).default_vat_rate;
  }

  const { data: progress } = await supabase
    .from("progress_lines")
    .select("position, position_code, description, unit, unit_price, current_qty")
    .eq("statement_id", statementId)
    .order("position");
  const lines = invoiceLinesFromStatement(progress ?? []);
  const amount = round2(lines.reduce((sum, l) => sum + l.amount, 0));
  if (lines.length === 0 || amount <= 0) return { error: "Er zijn geen hoeveelheden voor deze periode om te factureren." };

  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({
      kind: "vordering",
      project_id: st.project_id,
      progress_statement_id: statementId,
      quote_id: null,
      percentage: 100,
      amount_excl_vat: amount,
      vat_rate: vatRate,
    })
    .select("id")
    .single();
  if (error || !invoice) {
    // The unique index on progress_statement_id means a parallel click already made it.
    const { data: again } = await supabase.from("invoices").select("id").eq("progress_statement_id", statementId).maybeSingle();
    if (again) return { ok: true, id: again.id };
    return { error: "Factuur maken is mislukt." };
  }

  const { error: linesError } = await supabase.from("invoice_lines").insert(lines.map((l) => ({ ...l, invoice_id: invoice.id })));
  if (linesError) {
    await supabase.from("invoices").delete().eq("id", invoice.id);
    return { error: "De factuurlijnen konden niet aangemaakt worden." };
  }

  refresh(st.project_id, statementId);
  return { ok: true, id: invoice.id };
}
