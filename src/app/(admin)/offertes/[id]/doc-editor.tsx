"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { QuoteDocument, type QuoteDocData } from "@/components/document/quote-document";
import { FitToWidth } from "@/components/ui/fit-to-width";
import ui from "@/components/ui/ui.module.css";
import { PAGE } from "@/lib/document";
import styles from "./builder.module.css";
import { updateQuoteSettings } from "./actions";

type Props = {
  quoteId: string;
  vatRate: number;
  validUntil: string | null;
  intro: string | null;
  terms: string | null;
  title: string | null;
  footer: string | null;
  doc: QuoteDocData;
};

const PAGE_PX = Math.round((PAGE.width * 96) / 25.4);

export function DocumentEditor({ quoteId, vatRate: vatProp, validUntil: validProp, intro: introProp, terms: termsProp, title: titleProp, footer: footerProp, doc }: Props) {
  const [title, setTitle] = useState(titleProp ?? "");
  const [intro, setIntro] = useState(introProp ?? "");
  const [terms, setTerms] = useState(termsProp ?? "");
  const [footer, setFooter] = useState(footerProp ?? "");
  const [vatRate, setVatRate] = useState(String(vatProp));
  const [validUntil, setValidUntil] = useState(validProp ?? "");
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const [showPreview, setShowPreview] = useState(false);
  const { toast } = useToastStack();

  const edit = (set: (v: string) => void, v: string) => {
    set(v);
    setError(undefined);
    setSaved(false);
  };

  // Compared with the saved values from the server, so the hint disappears once a save has landed.
  const vatNumber = Number(vatRate);
  const vatInvalid = vatRate.trim() === "" || !Number.isFinite(vatNumber) || vatNumber < 0 || vatNumber > 100;
  const dirty =
    title.trim() !== (titleProp ?? "") ||
    intro.trim() !== (introProp ?? "") ||
    terms.trim() !== (termsProp ?? "") ||
    footer.trim() !== (footerProp ?? "") ||
    vatNumber !== vatProp ||
    validUntil !== (validProp ?? "");

  // Lines come from the server prop on every render, so a rename or reorder shows after the refresh.
  const preview: QuoteDocData = {
    ...doc,
    title: title || null,
    intro: intro || null,
    terms: terms || null,
    footer: footer || null,
    vatRate: vatNumber || 0,
    validUntil: validUntil || null,
  };

  return (
    <div className={styles.editor}>
      <form
        className={`${ui.card} ${styles.settings}`}
        action={(fd) =>
          start(async () => {
            const r = await updateQuoteSettings(quoteId, fd);
            setError(r.error);
            setSaved(!!r.ok);
            if (r.ok) toast({ type: "success", title: "Document opgeslagen" });
          })
        }
      >
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Prijs en geldigheid</legend>
          <div className={ui.formGrid}>
            <Input label="BTW-percentage" name="vat_rate" type="number" min="0" max="100" step="0.01" error={vatInvalid ? "BTW-percentage moet tussen 0 en 100 liggen." : undefined} value={vatRate} onChange={(e) => edit(setVatRate, e.target.value)} />
            <Input label="Geldig tot" name="valid_until" type="date" value={validUntil} onChange={(e) => edit(setValidUntil, e.target.value)} />
          </div>
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Teksten op de offerte</legend>
          <Input label="Titel van het document" name="title" placeholder="Offerte" value={title} onChange={(e) => edit(setTitle, e.target.value)} />
          <Textarea label="Inleidende tekst" name="intro_text" description="Een korte inleiding boven de lijst met componenten." value={intro} onChange={(e) => edit(setIntro, e.target.value)} />
          <Textarea label="Voorwaarden" name="terms_text" description="Betalings- en leveringsvoorwaarden onderaan de offerte." value={terms} onChange={(e) => edit(setTerms, e.target.value)} />
          <Input label="Voettekst" name="footer" description="Leeg laten voor de standaard bedrijfsgegevens." value={footer} onChange={(e) => edit(setFooter, e.target.value)} />
        </fieldset>
        <div className={styles.saveRow}>
          <Button type="submit" variant="secondary" loading={pending} disabled={vatInvalid}>Document opslaan</Button>
          {error && <span role="alert" className={ui.error}>{error}</span>}
          {saved && !dirty && !error && <span role="status" className={ui.success}><Check size={14} strokeWidth={1.75} aria-hidden="true" /> Opgeslagen</span>}
          {dirty && !error && <span role="status" className={ui.muted}>Niet opgeslagen wijzigingen</span>}
        </div>
      </form>

      <div className={styles.previewToggle}>
        <Button type="button" variant="secondary" aria-expanded={showPreview} onClick={() => setShowPreview((v) => !v)}>
          {showPreview ? "Voorbeeld verbergen" : "Voorbeeld tonen"}
        </Button>
        <Link href={`/offertes/${quoteId}/voorbeeld`} className={ui.muted}>Open de afdrukweergave</Link>
      </div>
      {showPreview && (
        <section className={styles.previewCol} aria-label="Voorbeeld van de offerte">
          <FitToWidth width={PAGE_PX}>
            <QuoteDocument data={preview} />
          </FitToWidth>
        </section>
      )}
    </div>
  );
}
