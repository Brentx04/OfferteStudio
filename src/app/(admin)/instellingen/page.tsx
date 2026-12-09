import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { getCompany } from "@/lib/company";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const company = await getCompany();
  return (
    <div className={`${ui.page} ${ui.narrow}`}>
      <PageHeader
        title="Instellingen"
        description="Bedrijfsgegevens en huisstijl. Ze verschijnen in de app, op offertes, facturen en in e-mails."
      />
      <SettingsForm company={company} />
    </div>
  );
}
