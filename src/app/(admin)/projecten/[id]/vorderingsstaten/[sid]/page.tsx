import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { appUrl } from "@/lib/email";
import { KIND_LABEL, projectNumber } from "@/lib/progress";
import { formatMonth } from "@/lib/format";
import { StatementStatusBadge } from "../../../badges";
import { loadStatement } from "./data";
import { StatementEditor } from "./statement-editor";

export default async function StatementPage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const st = await loadStatement(await createClient(), sid, "id", id);
  if (!st) notFound();

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: `/projecten/${st.projectId}`, label: st.projectName }}
        title={`Vorderingsstaat ${st.number}`}
        badge={<StatementStatusBadge status={st.status} />}
        description={[KIND_LABEL[st.kind], formatMonth(st.period), projectNumber(st.projectNumber, st.projectCreatedAt), st.client || null].filter(Boolean).join(" · ")}
      />
      <StatementEditor
        statement={{
          id: st.id,
          projectId: st.projectId,
          status: st.status,
          publicLink: `${appUrl()}/v/${st.token}`,
          approvalMethod: st.approvalMethod,
          approvalNote: st.approvalNote,
          approvalFileName: st.approvalFileName,
          invoiceId: st.invoiceId,
        }}
        lines={st.lines}
      />
    </div>
  );
}
