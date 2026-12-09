import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

export type Company = {
  name: string;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  vat_number: string | null;
  email: string | null;
  phone: string | null;
  logo_url: string | null;
  accent_color: string;
  default_vat_rate: number;
  quote_validity_days: number;
};

export const DEFAULT_COMPANY: Company = {
  name: "Electro Technics",
  address: null,
  postal_code: null,
  city: null,
  vat_number: null,
  email: null,
  phone: null,
  logo_url: null,
  accent_color: "#ef4444",
  default_vat_rate: 21,
  quote_validity_days: 30,
};

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHexColor = (s: string) => HEX.test(s);

// Company settings are one row that changes rarely, so they are cached and tagged.
// The admin client reads no cookies, which keeps the root layout prerenderable.
// Failures throw so they are never cached; only a missing row yields the defaults.
async function loadCompanyCached(): Promise<Company> {
  "use cache";
  cacheTag("company-settings");
  cacheLife("hours");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase env missing");
  const { data, error } = await createAdminClient().from("company_settings").select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return DEFAULT_COMPANY;
  return {
    ...DEFAULT_COMPANY,
    name: data.name || DEFAULT_COMPANY.name,
    address: data.address ?? null,
    postal_code: data.postal_code ?? null,
    city: data.city ?? null,
    vat_number: data.vat_number ?? null,
    email: data.email ?? null,
    phone: data.phone ?? null,
    logo_url: data.logo_url ?? null,
    accent_color: isHexColor(data.accent_color ?? "") ? data.accent_color : DEFAULT_COMPANY.accent_color,
    default_vat_rate: Number(data.default_vat_rate ?? DEFAULT_COMPANY.default_vat_rate),
    quote_validity_days: Number(data.quote_validity_days ?? DEFAULT_COMPANY.quote_validity_days),
  };
}

// Falls back to the defaults on any failure so the build and the app keep working.
export async function getCompany(): Promise<Company> {
  try {
    return await loadCompanyCached();
  } catch {
    return DEFAULT_COMPANY;
  }
}

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Text color with the higher WCAG contrast on the accent.
function foregroundOn(rgb: number[]) {
  const l = luminance(rgb);
  const white = 1.05 / (l + 0.05);
  const dark = (l + 0.05) / (luminance(rgbOf("#16181d")) + 0.05);
  return white >= dark ? "#ffffff" : "#16181d";
}

// CSS that overrides Arc's accent tokens for the saved accent. Mirrors the variables the
// accent presets in foundation.css set. The hex is validated, so the string is safe to inline.
export function accentCss(hex: string): string {
  const h = isHexColor(hex) ? hex : DEFAULT_COMPANY.accent_color;
  const rgb = rgbOf(h);
  const fg = foregroundOn(rgb);
  // Approximation of the dark-mode accent: 72% accent mixed with 28% white.
  const fgDark = foregroundOn(rgb.map((v) => v * 0.72 + 255 * 0.28));
  return (
    `html:root[data-accent]{--accent:${h};--accent-strong:color-mix(in oklch,${h} 78%,black);--accent-subtle:color-mix(in srgb,${h} 14%,transparent);--accent-foreground:${fg};--control-on:${h};--control-thumb-on:${fg};--control-glyph:${fg};}` +
    `html:root[data-theme="dark"][data-accent]{--accent:color-mix(in oklch,${h} 72%,white);--accent-strong:color-mix(in oklch,${h} 45%,white);--accent-subtle:color-mix(in srgb,${h} 22%,transparent);--accent-foreground:${fgDark};--control-on:${h};--control-thumb-on:${fg};--control-glyph:${fg};--control-fill:${h};}`
  );
}
