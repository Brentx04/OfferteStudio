"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { FileDropzone } from "@/components/arc/file-dropzone/file-dropzone";
import { Input } from "@/components/arc/input/input";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { Logo } from "@/components/brand/logo";
import ui from "@/components/ui/ui.module.css";
import type { Company } from "@/lib/company";
import { updateCompanySettings } from "./actions";
import styles from "./settings.module.css";

const HEX = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_ACCENT = "#ef4444";
const MAX_LOGO = 200 * 1024;

// Readable text on a user-chosen accent: dark ink on light colours, white on dark ones.
function onAccent(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#111111" : "#ffffff";
}

export type CalcSettings = {
  labor_rate: number;
  margin_materiaal: number;
  margin_arbeid: number;
  margin_onderaanneming: number;
  margin_materieel: number;
};

export function SettingsForm({ company, calc }: { company: Company; calc: CalcSettings }) {
  const [state, setState] = useState<{ error?: string; saved?: boolean }>({});
  const [pending, start] = useTransition();
  const [name, setName] = useState(company.name);
  const [accent, setAccent] = useState(company.accent_color);
  const [logo, setLogo] = useState(company.logo_url ?? "");
  const [reading, setReading] = useState(false);
  const [logoError, setLogoError] = useState("");
  const readId = useRef(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewId = useId();
  const [dropKey, setDropKey] = useState(0);
  const { toast } = useToastStack();
  const [address, setAddress] = useState(company.address ?? "");
  const [postal, setPostal] = useState(company.postal_code ?? "");
  const [city, setCity] = useState(company.city ?? "");
  const [vat, setVat] = useState(company.vat_number ?? "");
  const [email, setEmail] = useState(company.email ?? "");
  const [phone, setPhone] = useState(company.phone ?? "");
  const [validity, setValidity] = useState(String(company.quote_validity_days));
  const accentValid = HEX.test(accent);
  const shownAccent = accentValid ? accent : FALLBACK_ACCENT;
  const cityLine = [postal.trim(), city.trim()].filter(Boolean).join(" ");
  const lines = [
    address.trim(),
    cityLine,
    vat.trim() && `BTW ${vat.trim()}`,
    email.trim(),
    phone.trim(),
  ].filter(Boolean) as string[];

  function readLogo(files: File[]) {
    // Any new selection invalidates a read that is still running.
    const id = ++readId.current;
    setReading(false);
    const file = files[0];
    if (!file) {
      // Dropzone emptied: fall back to the saved logo. Only "Logo verwijderen" clears that one.
      setLogo(company.logo_url ?? "");
      setLogoError("");
      return;
    }
    if (file.size > MAX_LOGO || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) {
      setLogoError("Het logo moet een PNG, JPG, WebP of SVG van maximaal 200 kB zijn.");
      return;
    }
    setLogoError("");
    const reader = new FileReader();
    setReading(true);
    reader.onload = () => {
      if (id !== readId.current) return;
      setLogo(String(reader.result));
      setReading(false);
    };
    reader.onerror = () => {
      if (id !== readId.current) return;
      setReading(false);
      setLogoError("Het logo kon niet gelezen worden. Probeer een ander bestand.");
    };
    reader.readAsDataURL(file);
  }

  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await updateCompanySettings(fd);
          setState({ error: r.error, saved: r.ok });
          if (r.ok) toast({ type: "success", title: "Instellingen opgeslagen" });
        })
      }
      onChange={() => state.saved && setState({})}
      className={styles.form}
    >
      <div className={styles.cols}>
        <div className={styles.main}>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Bedrijfsgegevens</legend>
            <p className={styles.hint}>Staan in de kop en voet van elke offerte en factuur.</p>
            <Input label="Bedrijfsnaam" name="name" autoComplete="organization" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Adres" name="address" autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} />
            <div className={ui.formGrid}>
              <Input label="Postcode" name="postal_code" autoComplete="postal-code" value={postal} onChange={(e) => setPostal(e.target.value)} />
              <Input label="Gemeente" name="city" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <Input label="BTW-nummer" name="vat_number" autoComplete="off" spellCheck={false} placeholder="BE0123.456.789" value={vat} onChange={(e) => setVat(e.target.value)} />
            <div className={ui.formGrid}>
              <Input label="E-mail" name="email" autoComplete="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Input label="Telefoon" name="phone" autoComplete="tel" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Huisstijl</legend>
            <p className={styles.hint}>Je logo en accentkleur in de app, op documenten en in e-mails.</p>
            <FileDropzone
              key={dropKey}
              label="Logo"
              description="Sleep je logo hierheen of kies een bestand op je apparaat."
              note="PNG, JPG, WebP of SVG, maximaal 200 kB."
              dropLabel="Laat los om het logo toe te voegen"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              multiple={false}
              maxFiles={1}
              maxSize={MAX_LOGO}
              messages={{
                notAccepted: (n) => `${n} is geen PNG, JPG, WebP of SVG.`,
                tooMany: () => "Kies één logo.",
                tooLarge: (size) => `Het logo is groter dan ${size}.`,
                failed: "Mislukt: ",
                uploadFailed: "Uploaden is mislukt",
                someRejected: "Niet alle bestanden zijn toegevoegd.",
                uploading: "Bezig met uploaden",
                uploaded: "Toegevoegd",
                retry: "Opnieuw proberen",
                remove: "Verwijderen",
                uploadingAria: (n) => `${n} wordt geüpload`,
                retryAria: (n) => `${n} opnieuw proberen`,
                removeAria: (n) => `${n} verwijderen`,
                added: (count) => (count === 1 ? "1 bestand toegevoegd" : `${count} bestanden toegevoegd`),
                listLabel: "Bestanden",
                removed: (n) => `${n} verwijderd`,
                uploadedAnnounce: (n) => `${n} toegevoegd`,
                failedAnnounce: (n, reason) => `${n} mislukt. ${reason}`,
                retrying: (n) => `${n} wordt opnieuw geprobeerd`,
              }}
              onFilesChange={readLogo}
            />
            {logoError && <p role="alert" className={ui.error}>{logoError}</p>}
            <input type="hidden" name="logo_url" value={logo} />
            {logo && (
              <div className={styles.row}>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    readId.current++;
                    setReading(false);
                    setLogo("");
                    setLogoError("");
                    setDropKey((k) => k + 1);
                    setState({});
                  }}
                >
                  Logo verwijderen
                </Button>
              </div>
            )}
            <div className={styles.accentRow}>
              <Input
                label="Accentkleur"
                name="accent_color"
                description="Hexcode, bijvoorbeeld #ef4444."
                value={accent}
                error={accentValid ? undefined : "Accentkleur moet een hexcode zijn zoals #ef4444."}
                onChange={(e) => setAccent(e.target.value.trim())}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
              />
              <span className={styles.swatch} style={{ background: shownAccent }}>
                <input
                  type="color"
                  className={styles.swatchInput}
                  aria-label="Kies accentkleur"
                  value={accentValid ? accent.toLowerCase() : FALLBACK_ACCENT}
                  onChange={(e) => setAccent(e.target.value)}
                />
              </span>
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Offertes</legend>
            <p className={styles.hint}>Standaardwaarden voor nieuwe offertes. Bestaande offertes veranderen niet.</p>
            <div className={ui.formGrid}>
              <Input label="Standaard btw-percentage" name="default_vat_rate" type="number" min="0" max="100" step="0.01" description="Percentage, bijvoorbeeld 21" defaultValue={company.default_vat_rate} />
              <Input label="Geldigheid offerte in dagen" name="quote_validity_days" type="number" min="1" max="365" step="1" description="Aantal dagen" value={validity} onChange={(e) => setValidity(e.target.value)} />
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Calculatie</legend>
            <p className={styles.hint}>Standaard voor nieuwe offertes. Per offerte aan te passen. Dit zijn testwaarden: pas ze aan voor je ze in een echte offerte gebruikt.</p>
            <Input label="Uurtarief arbeid" name="labor_rate" type="number" inputMode="decimal" min="0" max="1000" step="0.01" description="Kostprijs per uur in euro" required defaultValue={calc.labor_rate} />
            <div className={ui.formGrid}>
              <Input label="Marge materiaal" name="margin_materiaal" type="number" inputMode="decimal" min="0" max="1000" step="0.01" description="Percentage" required defaultValue={calc.margin_materiaal} />
              <Input label="Marge arbeid" name="margin_arbeid" type="number" inputMode="decimal" min="0" max="1000" step="0.01" description="Percentage" required defaultValue={calc.margin_arbeid} />
              <Input label="Marge onderaanneming" name="margin_onderaanneming" type="number" inputMode="decimal" min="0" max="1000" step="0.01" description="Percentage" required defaultValue={calc.margin_onderaanneming} />
              <Input label="Marge materieel" name="margin_materieel" type="number" inputMode="decimal" min="0" max="1000" step="0.01" description="Percentage" required defaultValue={calc.margin_materieel} />
            </div>
          </fieldset>

          <div className={styles.saveRow}>
            <Button type="submit" loading={pending} disabled={reading || !accentValid}>Instellingen opslaan</Button>
            {state.error && <span role="alert" className={ui.error}>{state.error}</span>}
            {state.saved && !state.error && (
              <span role="status" className={ui.success}>
                <Check size={14} strokeWidth={1.75} aria-hidden="true" /> Opgeslagen
              </span>
            )}
          </div>
        </div>

        <aside className={styles.side} aria-label="Voorbeeld">
          <div className={styles.previewToggle}>
            <Button type="button" variant="ghost" aria-expanded={previewOpen} aria-controls={previewId} onClick={() => setPreviewOpen((o) => !o)}>
              {previewOpen ? "Voorbeeld verbergen" : "Voorbeeld tonen"}
            </Button>
          </div>
          <div id={previewId} className={styles.preview} data-open={previewOpen}>
            <div className={styles.previewHead}>
              <p className={styles.previewTitle}>Voorbeeld</p>
              <p className={styles.previewCaption}>Zo ziet de kop van je offertes en e-mails eruit.</p>
            </div>
            <div className={styles.doc}>
              <Logo size={34} name={name || "Bedrijfsnaam"} logoUrl={logo || null} accent={shownAccent} />
              {lines.length > 0 && (
                <p className={styles.docLines}>
                  {lines.map((l, i) => <span key={`${i}-${l}`}>{l}</span>)}
                </p>
              )}
              <hr className={styles.docRule} style={{ background: shownAccent }} />
              <div className={styles.docTitle}>
                <span className={styles.docName}>Offerte</span>
                <span className={styles.docMeta}>Geldig {validity || "0"} dagen</span>
              </div>
              <span className={styles.pill} style={{ background: shownAccent, color: onAccent(shownAccent) }} aria-hidden="true">
                Offerte goedkeuren
              </span>
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}
