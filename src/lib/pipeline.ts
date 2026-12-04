export const PIPELINE = [
  { status: "nieuwe_aanvraag", label: "Nieuwe aanvraag" },
  { status: "te_contacteren", label: "Te contacteren" },
  { status: "gecontacteerd", label: "Gecontacteerd" },
  { status: "offerte_op_te_maken", label: "Offerte op te maken" },
  { status: "offerte_opgemaakt_niet_verstuurd", label: "Offerte opgemaakt niet verstuurd" },
  { status: "offerte_verstuurd", label: "Offerte verstuurd" },
  { status: "wachten", label: "Wachten" },
  { status: "goedgekeurd", label: "Goedgekeurd" },
  { status: "afgekeurd", label: "Afgekeurd" },
] as const;

export type PipelineStatus = (typeof PIPELINE)[number]["status"];

export const statusLabel = (s: string) => PIPELINE.find((p) => p.status === s)?.label ?? s;

export const statusTone = (s: string): "neutral" | "success" | "info" | "warning" | "danger" =>
  s === "goedgekeurd" ? "success" : s === "afgekeurd" ? "danger" : s === "offerte_verstuurd" || s === "wachten" ? "info" : s === "nieuwe_aanvraag" || s === "te_contacteren" ? "warning" : "neutral";

export const quoteStatusLabel = (s: string) =>
  ({
    draft: "Concept",
    sent: "Verstuurd",
    approved: "Goedgekeurd",
    rejected: "Geweigerd",
    revision_requested: "Aangepaste offerte gevraagd",
  })[s] ?? s;
