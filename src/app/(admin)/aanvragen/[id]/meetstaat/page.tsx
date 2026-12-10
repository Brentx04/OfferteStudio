import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { createClient } from "@/lib/supabase/server";
import { ImportWizard } from "./import-wizard";

export default async function MeetstaatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: req } = await supabase.from("requests").select("id, title").eq("id", id).maybeSingle();
  if (!req) notFound();

  const { data: docs } = await supabase
    .from("request_documents")
    .select("id, file_name")
    .eq("request_id", id)
    .eq("kind", "meetstaat")
    .order("uploaded_at", { ascending: false });
  const files = (docs ?? []).filter((d) => /\.xlsx$/i.test(d.file_name));

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ href: `/aanvragen/${req.id}`, label: req.title }}
        title="Meetstaat importeren"
        description="Lees een Excel-meetstaat in als nieuwe offerte. Je kiest zelf welke kolom waarvoor dient."
      />
      <ImportWizard requestId={req.id} docs={files} />
    </div>
  );
}
