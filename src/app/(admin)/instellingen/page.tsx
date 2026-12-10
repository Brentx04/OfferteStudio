import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { getCompany } from "@/lib/company";
import { createClient } from "@/lib/supabase/server";
import { SettingsForm, type CalcSettings } from "./settings-form";

export default async function SettingsPage() {
  const supabase = await createClient();
  const [company, { data }] = await Promise.all([
    getCompany(),
    supabase
      .from("company_settings")
      .select("labor_rate, margin_materiaal, margin_arbeid, margin_onderaanneming, margin_materieel")
      .maybeSingle(),
  ]);
  const calc: CalcSettings = {
    labor_rate: Number(data?.labor_rate ?? 0),
    margin_materiaal: Number(data?.margin_materiaal ?? 0),
    margin_arbeid: Number(data?.margin_arbeid ?? 0),
    margin_onderaanneming: Number(data?.margin_onderaanneming ?? 0),
    margin_materieel: Number(data?.margin_materieel ?? 0),
  };
  return (
    <div className={ui.page}>
      <PageHeader
        title="Instellingen"
        description="Bedrijfsgegevens, huisstijl en calculatie. Ze verschijnen in de app, op offertes, facturen en in e-mails."
      />
      <SettingsForm company={company} calc={calc} />
    </div>
  );
}
