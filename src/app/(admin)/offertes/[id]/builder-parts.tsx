"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Eye, ExternalLink, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Select } from "@/components/arc/select/select";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import styles from "./builder.module.css";
import { sendQuote, type SendQuoteResult } from "./send-actions";
import { addQuoteLine, removeLine, updateLineQuantity, updateQuoteSettings } from "./actions";

export function AddComponent({ quoteId, options }: { quoteId: string; options: { value: string; label: string }[] }) {
  const [value, setValue] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <div className={styles.add}>
      <div className={styles.addSelect}>
        <Select label="Component toevoegen" placeholder="Kies een component" options={options} value={value} onValueChange={setValue} />
      </div>
      <Button
        disabled={!value}
        loading={pending}
        onClick={() =>
          start(async () => {
            const res = await addQuoteLine(quoteId, value!);
            setError(res.error);
            if (res.ok) setValue(undefined);
          })
        }
      >
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Toevoegen
      </Button>
      {error && <span role="alert" className={ui.error}>{error}</span>}
    </div>
  );
}

export function QuantityInput({ quoteId, lineId, quantity }: { quoteId: string; lineId: string; quantity: number }) {
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  return (
    <div>
      <Input
        label="Aantal"
        type="number"
        min="0.001"
        step="any"
        defaultValue={quantity}
        error={error}
        onBlur={(e) => {
          const q = Number(e.currentTarget.value);
          if (q === quantity) return;
          start(async () => setError((await updateLineQuantity(quoteId, lineId, q)).error));
        }}
      />
    </div>
  );
}

export function RemoveLine({ quoteId, lineId, name }: { quoteId: string; lineId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" aria-label={`${name} verwijderen`} loading={pending} onClick={() => start(async () => { await removeLine(quoteId, lineId); })}>
      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
    </Button>
  );
}

export function SettingsForm({ quoteId, vatRate, validUntil, intro, terms, title, footer }: { quoteId: string; vatRate: number; validUntil: string | null; intro: string | null; terms: string | null; title: string | null; footer: string | null }) {
  const [state, setState] = useState<{ error?: string; saved?: boolean }>({});
  const [pending, start] = useTransition();
  const { toast } = useToastStack();
  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = await updateQuoteSettings(quoteId, fd);
          setState({ error: r.error, saved: r.ok });
          if (r.ok) toast({ type: "success", title: "Instellingen opgeslagen" });
        })
      }
      onChange={() => state.saved && setState({})}
      className={styles.settings}
    >
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Prijs en geldigheid</legend>
        <div className={ui.formGrid}>
          <Input label="BTW-percentage" name="vat_rate" type="number" min="0" max="100" step="0.01" defaultValue={vatRate} />
          <Input label="Geldig tot" name="valid_until" type="date" defaultValue={validUntil ?? ""} />
        </div>
      </fieldset>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Teksten op de offerte</legend>
        <Input label="Titel van het document" name="title" placeholder="Offerte" defaultValue={title ?? ""} />
        <Textarea label="Inleidende tekst" name="intro_text" description="Een korte inleiding boven de lijst met componenten." defaultValue={intro ?? ""} />
        <Textarea label="Voorwaarden" name="terms_text" description="Betalings- en leveringsvoorwaarden onderaan de offerte." defaultValue={terms ?? ""} />
        <Input label="Voettekst" name="footer" description="Leeg laten voor de standaard bedrijfsgegevens." defaultValue={footer ?? ""} />
      </fieldset>
      <div className={styles.saveRow}>
        <Button type="submit" variant="secondary" loading={pending}>Instellingen opslaan</Button>
        {state.error && <span role="alert" className={ui.error}>{state.error}</span>}
        {state.saved && !state.error && (
          <span role="status" className={ui.success}>
            <Check size={14} strokeWidth={1.75} aria-hidden="true" /> Opgeslagen
          </span>
        )}
      </div>
    </form>
  );
}

export function PreviewButton({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Button type="button" variant="secondary" onClick={() => router.push(href)}>
      <Eye size={16} strokeWidth={1.75} aria-hidden="true" /> Voorbeeld bekijken
    </Button>
  );
}

export function SendQuote({ quoteId, status, link, hasLines, clientEmail }: { quoteId: string; status: string; link: string; hasLines?: boolean; clientEmail?: string }) {
  const [result, setResult] = useState<SendQuoteResult>();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const { toast } = useToastStack();
  const shownLink = result?.link ?? (status !== "draft" ? link : undefined);
  const canSend = status === "draft" && !result?.ok;

  return (
    <div className={styles.linkBox}>
      {canSend && (
        <>
          <p className={styles.stepText}>
            {hasLines === false
              ? "Voeg eerst een component toe aan de offerte."
              : `De klant krijgt een e-mail${clientEmail ? ` op ${clientEmail}` : ""} met een link naar de offerte.`}
          </p>
          <Button
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await sendQuote(quoteId);
                setResult(r);
                if (r.ok) toast({ type: "success", title: "Offerte verstuurd", description: r.emailed ? "De klant heeft een e-mail gekregen." : undefined });
              })
            }
          >
            <Send size={16} strokeWidth={1.75} aria-hidden="true" /> Offerte versturen
          </Button>
        </>
      )}
      {result?.error && <p role="alert" className={ui.error}>{result.error}</p>}
      {result?.ok && (
        <p role="status" className={result.emailed ? ui.success : styles.stepText}>
          {result.emailed && <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
          {result.emailed ? "Offerte verstuurd per e-mail." : result.emailNote}
        </p>
      )}
      {shownLink && (
        <>
          <span className={styles.linkLabel}>Link voor de klant</span>
          <code className={styles.code}>{shownLink}</code>
          <div className={styles.btnRow}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(shownLink);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={14} strokeWidth={1.75} aria-hidden="true" />}
              {copied ? "Gekopieerd" : "Link kopiëren"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => window.open(shownLink, "_blank", "noopener")}>
              <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" /> Openen
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
