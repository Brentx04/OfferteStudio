import { Badge } from "@/components/arc/badge/badge";
import { quoteStatusLabel, statusLabel, statusTone } from "@/lib/pipeline";

const quoteTone = (s: string) =>
  s === "approved" ? "success" : s === "rejected" ? "danger" : s === "revision_requested" ? "warning" : s === "sent" ? "info" : "neutral";

/** Badge for a pipeline (request) status. Same colour and label everywhere. */
export function RequestStatusBadge({ status, size }: { status: string; size?: "sm" | "md" }) {
  return <Badge dot size={size} tone={statusTone(status)}>{statusLabel(status)}</Badge>;
}

/** Badge for a quote status. */
export function QuoteStatusBadge({ status, size }: { status: string; size?: "sm" | "md" }) {
  return <Badge dot size={size} tone={quoteTone(status)}>{quoteStatusLabel(status)}</Badge>;
}
