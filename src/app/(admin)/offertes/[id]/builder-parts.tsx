"use client";

import { useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Copy, Eye, ExternalLink, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { InlineEdit } from "@/components/arc/inline-edit/inline-edit";
import { Select } from "@/components/arc/select/select";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import styles from "./builder.module.css";
import { sendQuote, type SendQuoteResult } from "./send-actions";
import { addQuoteLine, moveLine, removeLine, updateLineName, updateLineQuantity } from "./actions";

export type BuilderTab = "calculatie" | "document" | "versturen";
const TAB_EVENT = "builder-tab";
const tabFromHash = (): BuilderTab => {
  const h = window.location.hash.slice(1);
  return h === "document" || h === "versturen" ? h : "calculatie";
};
const subscribeTab = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  window.addEventListener(TAB_EVENT, cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener(TAB_EVENT, cb);
  };
};

/** Tabs for the builder. The active tab lives in the URL hash; all panels stay mounted so edits and filters survive a switch. */
export function BuilderTabs({ panels }: { panels: { value: BuilderTab; label: string; content: ReactNode }[] }) {
  const tab = useSyncExternalStore(subscribeTab, tabFromHash, () => "calculatie" as BuilderTab);
  const active = panels.some((p) => p.value === tab) ? tab : panels[0].value;
  return (
    <div className={styles.panels}>
      <SegmentedControl
        label="Onderdeel van de offerte"
        options={panels.map((p) => ({ value: p.value, label: p.label }))}
        value={active}
        onValueChange={(v) => {
          history.replaceState(null, "", `#${v}`);
          window.dispatchEvent(new Event(TAB_EVENT));
        }}
      />
      {panels.map((p) => (
        <div key={p.value} role="group" aria-label={p.label} hidden={p.value !== active} className={styles.panels}>
          {p.content}
        </div>
      ))}
    </div>
  );
}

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
  const { toast } = useToastStack();
  return (
    <Button
      variant="ghost"
      aria-label={`${name} verwijderen`}
      aria-disabled={pending || undefined}
      loading={pending}
      onClick={() => {
        if (pending) return;
        start(async () => {
          const res = await removeLine(quoteId, lineId);
          if (res.error) toast({ type: "error", title: res.error });
        });
      }}
    >
      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
    </Button>
  );
}

export function LineName({ quoteId, lineId, name }: { quoteId: string; lineId: string; name: string }) {
  return (
    <InlineEdit
      label="Naam van de regel"
      value={name}
      variant="body"
      validate={(next) => {
        const n = next.trim();
        if (n.length < 1) return "Geef de regel een naam.";
        return n.length > 200 ? "De naam mag maximaal 200 tekens lang zijn." : null;
      }}
      onSave={async (next) => {
        const r = await updateLineName(quoteId, lineId, next);
        if (r.error) throw new Error(r.error);
      }}
    />
  );
}

export function MoveLine({ quoteId, lineId, name, first, last }: { quoteId: string; lineId: string; name: string; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  const { toast } = useToastStack();
  const move = (dir: -1 | 1) =>
    start(async () => {
      const res = await moveLine(quoteId, lineId, dir);
      if (res.error) toast({ type: "error", title: res.error });
    });
  return (
    <div className={styles.move}>
      <Button variant="ghost" aria-label={`${name} omhoog verplaatsen`} aria-disabled={first || pending || undefined} onClick={() => { if (!first && !pending) move(-1); }}>
        <ArrowUp size={16} strokeWidth={1.75} aria-hidden="true" />
      </Button>
      <Button variant="ghost" aria-label={`${name} omlaag verplaatsen`} aria-disabled={last || pending || undefined} onClick={() => { if (!last && !pending) move(1); }}>
        <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </div>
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
