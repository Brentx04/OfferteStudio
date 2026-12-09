"use client";

import { useRef, useState, useTransition } from "react";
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

export function SettingsForm({ company }: { company: Company }) {
  const [state, setState] = useState<{ error?: string; saved?: boolean }>({});
  const [pending, start] = useTransition();
  const [name, setName] = useState(company.name);
  const [accent, setAccent] = useState(company.accent_color);
  const [logo, setLogo] = useState(company.logo_url ?? "");
  const [reading, setReading] = useState(false);
  const [logoError, setLogoError] = useState("");
  const readId = useRef(0);
  const [dropKey, setDropKey] = useState(0);
  const { toast } = useToastStack();
  const accentValid = HEX.test(accent);
  const shownAccent = accentValid ? accent : FALLBACK_ACCENT;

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
            <Input label="Bedrijfsnaam" name="name" autoComplete="organization" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Adres" name="address" autoComplete="street-address" defaultValue={company.address ?? ""} />
            <div className={ui.formGrid}>
              <Input label="Postcode" name="postal_code" autoComplete="postal-code" defaultValue={company.postal_code ?? ""} />
              <Input label="Gemeente" name="city" autoComplete="address-level2" defaultValue={company.city ?? ""} />
            </div>
            <Input label="BTW-nummer" name="vat_number" autoComplete="off" spellCheck={false} defaultValue={company.vat_number ?? ""} />
            <div className={ui.formGrid}>
              <Input label="E-mail" name="email" autoComplete="email" type="email" defaultValue={company.email ?? ""} />
              <Input label="Telefoon" name="phone" autoComplete="tel" type="tel" defaultValue={company.phone ?? ""} />
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Huisstijl</legend>
            <FileDropzone
              key={dropKey}
              label="Logo"
              description="PNG, JPG, WebP of SVG, maximaal 200 kB."
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              multiple={false}
              maxFiles={1}
              maxSize={200 * 1024}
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
                description="Hexcode, bijvoorbeeld #ef4444. Wordt gebruikt in de app, op documenten en in e-mails."
                value={accent}
                error={accentValid ? undefined : "Accentkleur moet een hexcode zijn zoals #ef4444."}
                onChange={(e) => setAccent(e.target.value.trim())}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
              />
              <span className={styles.swatch} style={{ background: shownAccent }} aria-hidden="true" />
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Offertes</legend>
            <div className={ui.formGrid}>
              <Input label="Standaard btw-percentage" name="default_vat_rate" type="number" min="0" max="100" step="0.01" defaultValue={company.default_vat_rate} />
              <Input label="Geldigheid offerte in dagen" name="quote_validity_days" type="number" min="1" max="365" step="1" defaultValue={company.quote_validity_days} />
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
          <div className={styles.preview}>
            <p className={styles.previewTitle}>Voorbeeld</p>
            <div className={styles.previewBody}>
              <Logo size={34} name={name || "Bedrijfsnaam"} logoUrl={logo || null} accent={shownAccent} />
              <span className={styles.swatch} style={{ background: shownAccent }} aria-hidden="true" />
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}
