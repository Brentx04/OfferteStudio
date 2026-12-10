"use server";

import { revalidatePath, updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isHexColor } from "@/lib/company";

export type SettingsResult = { ok?: true; error?: string };

const MARGINS = [
  ["margin_materiaal", "materiaal"],
  ["margin_arbeid", "arbeid"],
  ["margin_onderaanneming", "onderaanneming"],
  ["margin_materieel", "materieel"],
] as const;

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const orNull = (s: string) => (s === "" ? null : s);
const LOGO = /^data:image\/(png|jpeg|webp|svg\+xml);base64,/;
// A hosted logo (for example on the company's own website). Only https, so it also shows in e-mails.
const LOGO_URL = /^https:\/\/[^\s"'<>]+$/;
const validLogo = (s: string) =>
  (LOGO.test(s) && s.length <= 300000) || (LOGO_URL.test(s) && s.length <= 2000);

export async function updateCompanySettings(fd: FormData): Promise<SettingsResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Je bent niet ingelogd." };

  const name = text(fd, "name");
  const email = text(fd, "email");
  const accent = text(fd, "accent_color");
  const vatRaw = text(fd, "default_vat_rate");
  const daysRaw = text(fd, "quote_validity_days");
  const logo = text(fd, "logo_url");
  const vat = Number(vatRaw);
  const days = Number(daysRaw);

  if (name.length < 1 || name.length > 120) return { error: "Geef een bedrijfsnaam op." };
  if (email !== "" && !/^\S+@\S+\.\S+$/.test(email)) return { error: "Dat e-mailadres lijkt niet te kloppen." };
  if (!isHexColor(accent)) return { error: "Accentkleur moet een hexcode zijn zoals #ef4444." };
  if (vatRaw === "" || !Number.isFinite(vat) || vat < 0 || vat > 100) return { error: "BTW-percentage moet tussen 0 en 100 liggen." };
  if (daysRaw === "" || !Number.isInteger(days) || days < 1 || days > 365) return { error: "Geldigheid moet tussen 1 en 365 dagen liggen." };
  if (logo !== "" && !validLogo(logo)) return { error: "Het logo moet een PNG, JPG, WebP of SVG van maximaal 200 kB zijn, of een https-adres." };

  const rate = Number(text(fd, "labor_rate").replace(",", "."));
  if (text(fd, "labor_rate") === "" || !Number.isFinite(rate) || rate < 0 || rate > 1000) return { error: "Uurtarief moet tussen 0 en 1000 euro liggen." };
  const margins: Record<string, number> = {};
  for (const [key, label] of MARGINS) {
    const raw = text(fd, key).replace(",", ".");
    const n = Number(raw);
    if (raw === "" || !Number.isFinite(n) || n < 0 || n > 1000) return { error: `Marge ${label} moet tussen 0 en 1000 procent liggen.` };
    margins[key] = n;
  }

  const { error } = await supabase.from("company_settings").upsert({
    id: true,
    name,
    address: orNull(text(fd, "address")),
    postal_code: orNull(text(fd, "postal_code")),
    city: orNull(text(fd, "city")),
    vat_number: orNull(text(fd, "vat_number")),
    email: orNull(email),
    phone: orNull(text(fd, "phone")),
    logo_url: orNull(logo),
    accent_color: accent,
    default_vat_rate: vat,
    quote_validity_days: days,
    labor_rate: rate,
    ...margins,
  });
  if (error) return { error: "Opslaan is mislukt." };

  updateTag("company-settings");
  revalidatePath("/", "layout");
  return { ok: true };
}
