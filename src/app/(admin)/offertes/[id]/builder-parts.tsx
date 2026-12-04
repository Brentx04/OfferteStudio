"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Select } from "@/components/arc/select/select";
import { sendQuote, type SendQuoteResult } from "./send-actions";
import { addQuoteLine, removeLine, updateLineQuantity, updateQuoteSettings } from "./actions";

export function AddComponent({ quoteId, options }: { quoteId: string; options: { value: string; label: string }[] }) {
  const [value, setValue] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <div style={{ display: "flex", gap: 12, alignItems: "end" }}>
      <div style={{ flex: 1, maxWidth: 360 }}>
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
        Toevoegen
      </Button>
      {error && <span role="alert" style={{ color: "var(--danger)" }}>{error}</span>}
    </div>
  );
}

export function QuantityInput({ quoteId, lineId, quantity }: { quoteId: string; lineId: string; quantity: number }) {
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  return (
    <div style={{ width: 90 }}>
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
      <Trash2 size={16} />
    </Button>
  );
}

export function SettingsForm({ quoteId, vatRate, validUntil, intro, terms, title, footer }: { quoteId: string; vatRate: number; validUntil: string | null; intro: string | null; terms: string | null; title: string | null; footer: string | null }) {
  const [state, setState] = useState<{ error?: string; saved?: boolean }>({});
  const [pending, start] = useTransition();
  return (
    <form
      action={(fd) => start(async () => { const r = await updateQuoteSettings(quoteId, fd); setState({ error: r.error, saved: r.ok }); })}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label="BTW-percentage" name="vat_rate" type="number" min="0" max="100" step="0.01" defaultValue={vatRate} />
        <Input label="Geldig tot" name="valid_until" type="date" defaultValue={validUntil ?? ""} />
      </div>
      <Input label="Titel van het document" name="title" placeholder="Offerte" defaultValue={title ?? ""} />
      <Textarea label="Inleidende tekst" name="intro_text" defaultValue={intro ?? ""} />
      <Textarea label="Voorwaarden" name="terms_text" defaultValue={terms ?? ""} />
      <Input label="Voettekst" name="footer" description="Leeg laten voor de standaard bedrijfsgegevens." defaultValue={footer ?? ""} />
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Button type="submit" variant="secondary" loading={pending}>Instellingen opslaan</Button>
        {state.error && <span role="alert" style={{ color: "var(--danger)" }}>{state.error}</span>}
        {state.saved && !state.error && <span style={{ color: "var(--success)" }}>Opgeslagen</span>}
      </div>
    </form>
  );
}

export function PreviewButton({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Button type="button" variant="secondary" onClick={() => router.push(href)}>
      Voorbeeld
    </Button>
  );
}

export function SendQuote({ quoteId, status, link }: { quoteId: string; status: string; link: string }) {
  const [result, setResult] = useState<SendQuoteResult>();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const shownLink = result?.link ?? (status !== "draft" ? link : undefined);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {status === "draft" && !result?.ok && (
        <Button loading={pending} onClick={() => start(async () => setResult(await sendQuote(quoteId)))}>
          Verstuur offerte
        </Button>
      )}
      {result?.error && <p role="alert" style={{ color: "var(--danger)" }}>{result.error}</p>}
      {result?.ok && (
        <p style={{ color: result.emailed ? "var(--success)" : "var(--text-secondary)", fontSize: 14 }}>
          {result.emailed ? "Offerte verstuurd per e-mail." : result.emailNote}
        </p>
      )}
      {shownLink && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>Link voor de klant</span>
          <code style={{ fontSize: 12, wordBreak: "break-all", color: "var(--text-secondary)" }}>{shownLink}</code>
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => { await navigator.clipboard.writeText(shownLink); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
            >
              {copied ? "Gekopieerd" : "Link kopiëren"}
            </Button>
            <a href={shownLink} target="_blank" rel="noreferrer">
              <Button type="button" variant="ghost" size="sm" tabIndex={-1}>Openen</Button>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
