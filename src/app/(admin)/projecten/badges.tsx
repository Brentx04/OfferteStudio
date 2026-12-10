import { Badge } from "@/components/arc/badge/badge";
import { PROJECT_STATUS_LABEL, STATUS_LABEL, STATUS_TONE, type StatementStatus } from "@/lib/progress";

/** Badge for a project status. */
export function ProjectStatusBadge({ status }: { status: string }) {
  const tone = status === "lopend" ? "info" : status === "opgeleverd" ? "success" : "neutral";
  return <Badge dot tone={tone}>{PROJECT_STATUS_LABEL[status] ?? status}</Badge>;
}

/** Badge for a progress statement status. */
export function StatementStatusBadge({ status, size }: { status: string; size?: "sm" | "md" }) {
  const s = status as StatementStatus;
  return <Badge dot size={size} tone={STATUS_TONE[s] ?? "neutral"}>{STATUS_LABEL[s] ?? status}</Badge>;
}
