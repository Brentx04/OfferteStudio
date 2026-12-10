import "server-only";
import type { StatementKind, StatementStatus } from "@/lib/progress";
import type { TableLine } from "../../../statement-table";

type One<T> = T | T[] | null;
const one = <T,>(v: One<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export type LoadedStatement = {
  id: string;
  projectId: string;
  projectNumber: number;
  projectCreatedAt: string;
  projectName: string;
  requestId: string;
  client: string;
  number: number;
  kind: StatementKind;
  period: string;
  status: StatementStatus;
  token: string;
  approvalMethod: "browserlink" | "upload" | null;
  approvalNote: string | null;
  approvalFileName: string | null;
  approvedAt: string | null;
  invoiceId: string | null;
  lines: TableLine[];
};

type Row = {
  id: string; project_id: string; number: number; kind: StatementKind; period: string; status: StatementStatus; public_token: string;
  approval_method: "browserlink" | "upload" | null; approval_note: string | null; approval_document_id: string | null; approved_at: string | null;
  projects: One<{ number: number; name: string; created_at: string; request_id: string; requests: One<{ clients: One<{ name: string }> }> }>;
};

// Works with the admin session client and with the service role (public approval page).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client generics differ per caller
export async function loadStatement(supabase: any, key: string, by: "id" | "token", projectId?: string): Promise<LoadedStatement | null> {
  let q = supabase
    .from("progress_statements")
    .select(
      "id, project_id, number, kind, period, status, public_token, approval_method, approval_note, approval_document_id, approved_at, projects(number, name, created_at, request_id, requests(clients(name)))",
    )
    .eq(by === "id" ? "id" : "public_token", key);
  if (projectId) q = q.eq("project_id", projectId);
  const { data: row } = (await q.maybeSingle()) as { data: Row | null };
  if (!row) return null;
  const project = one(row.projects);
  if (!project) return null;

  const [{ data: lines }, { data: invoice }, { data: doc }] = await Promise.all([
    supabase
      .from("progress_lines")
      .select("id, position_code, description, unit, planned_qty, unit_price, previous_qty, current_qty")
      .eq("statement_id", row.id)
      .order("position"),
    supabase.from("invoices").select("id").eq("progress_statement_id", row.id).maybeSingle(),
    row.approval_document_id
      ? supabase.from("request_documents").select("file_name").eq("id", row.approval_document_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return {
    id: row.id,
    projectId: row.project_id,
    projectNumber: project.number,
    projectCreatedAt: project.created_at,
    projectName: project.name,
    requestId: project.request_id,
    client: one(one(project.requests)?.clients)?.name ?? "",
    number: row.number,
    kind: row.kind,
    period: row.period,
    status: row.status,
    token: row.public_token,
    approvalMethod: row.approval_method,
    approvalNote: row.approval_note,
    approvalFileName: doc?.file_name ?? null,
    approvedAt: row.approved_at,
    invoiceId: invoice?.id ?? null,
    lines: ((lines ?? []) as Record<string, string | number | null>[]).map((l) => ({
      id: String(l.id),
      position_code: (l.position_code as string | null) ?? null,
      description: String(l.description),
      unit: (l.unit as string | null) ?? null,
      planned_qty: Number(l.planned_qty),
      unit_price: Number(l.unit_price),
      previous_qty: Number(l.previous_qty),
      current_qty: Number(l.current_qty),
    })),
  };
}
