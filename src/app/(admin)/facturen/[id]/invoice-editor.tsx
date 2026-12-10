"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Eye, Send } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { ButtonLink } from "@/components/ui/button-link";
import { QuoteDocument, type QuoteDocData } from "@/components/document/quote-document";
import { FitToWidth } from "@/components/ui/fit-to-width";
import ui from "@/components/ui/ui.module.css";
import { PAGE } from "@/lib/document";
import styles from "./invoice.module.css";
import { markInvoicePaid, markInvoiceSent, sendInvoice, updateInvoiceDocument } from "./actions";

const PAGE_PX = Math.round((PAGE.width * 96) / 25.4);

type EditorProps = {
  id: string;
  title: string;
  intro: string;
  terms: string;
  footer: string;
  dueDate: string;
  doc: QuoteDocData;
};

export function InvoiceEditor({ id, title: titleProp, intro: introProp, terms: termsProp, footer: footerProp, dueDate: dueProp, doc }: EditorProps) {
  const [title, setTitle] = useState(titleProp);
  const [intro, setIntro] = useState(introProp);
  const [terms, setTerms] = useState(termsProp);
  const [footer, setFooter] = useState(footerProp);
  const [dueDate, setDueDate] = useState(dueProp);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const edit = (set: (v: string) => void, v: string) => {
    set(v);
    setError(undefined);
    setSaved(false);
  };

  const dirty =
    title.trim() !== titleProp ||
    intro.trim() !== introProp ||
    terms.trim() !== termsProp ||
    footer.trim() !== footerProp ||
    dueDate !== dueProp;

  const preview: QuoteDocData = {
    ...doc,
    title,
    intro,
    terms,
    footer: footer || null,
    invoice: { ...doc.invoice!, dueDate },
  };

  return (
    <div className={styles.editor}>
      <form
        className={`${ui.card} ${styles.settings}`}
        action={(fd) =>
          start(async () => {
            const r = await updateInvoiceDocument(id, fd);
            setError(r.error);
            setSaved(!!r.ok);
          })
        }
      >
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Teksten op de factuur</legend>
          <Input label="Titel van het document" name="title" placeholder="Factuur" value={title} onChange={(e) => edit(setTitle, e.target.value)} />
          <Textarea label="Inleidende tekst" name="intro" value={intro} onChange={(e) => edit(setIntro, e.target.value)} />
          <Textarea label="Betalingsvoorwaarden" name="terms" description="Vermeld hier ook je rekeningnummer (IBAN)." value={terms} onChange={(e) => edit(setTerms, e.target.value)} />
          <Input label="Voettekst" name="footer" description="Leeg laten voor de standaard bedrijfsgegevens." value={footer} onChange={(e) => edit(setFooter, e.target.value)} />
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Betaling</legend>
          <Input label="Vervaldatum" name="due_date" type="date" value={dueDate} onChange={(e) => edit(setDueDate, e.target.value)} />
        </fieldset>
        <div className={styles.saveRow}>
          <Button type="submit" variant="secondary" loading={pending}>Document opslaan</Button>
          {error && <span role="alert" className={ui.error}>{error}</span>}
          {saved && !dirty && !error && <span role="status" className={ui.success}><Check size={14} strokeWidth={1.75} aria-hidden="true" /> Opgeslagen</span>}
          {dirty && !error && <span role="status" className={ui.muted}>Niet opgeslagen wijzigingen</span>}
        </div>
      </form>

      <section className={styles.previewCol} aria-label="Voorbeeld van de factuur">
        <FitToWidth width={PAGE_PX}>
          <QuoteDocument data={preview} />
        </FitToWidth>
      </section>
    </div>
  );
}

export function PreviewLink({ href }: { href: string }) {
  return (
    <ButtonLink href={href} variant="secondary">
      <Eye size={16} strokeWidth={1.75} aria-hidden="true" /> Voorbeeld en PDF
    </ButtonLink>
  );
}

type Sent = { emailed?: boolean; emailNote?: string };

// Without a link the invoice has no public page (statement invoice): it is sent by hand and only marked as sent here.
export function InvoiceActions({ id, status, hasEmail, link }: { id: string; status: string; hasEmail: boolean; link?: string }) {
  const [sent, setSent] = useState<Sent>();
  const [error, setError] = useState<string>();
  const [paidOk, setPaidOk] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [sending, startSend] = useTransition();
  const [paying, startPay] = useTransition();
  const { toast } = useToastStack();
  useEffect(() => () => clearTimeout(timer.current), []);
  const open = status === "created" || status === "sent";
  const manual = !link;
  const [marking, startMark] = useTransition();

  return (
    <div className={styles.block}>
      <div className={styles.blockHead}>Versturen en afronden</div>
      {open && (
        <>
          {manual ? (
            <>
              <p className={styles.text}>Deze factuur heeft geen klantlink. Open het voorbeeld, sla de factuur en de vorderingsstaat op als PDF en verstuur ze zelf.</p>
              {status === "created" && (
                <Button
                  loading={marking}
                  disabled={paying}
                  onClick={() =>
                    startMark(async () => {
                      const r = await markInvoiceSent(id);
                      setError(r.error);
                      setPaidOk(false);
                      if (r.ok) toast({ type: "success", title: "Factuur gemarkeerd als verstuurd" });
                    })
                  }
                >
                  <Send size={16} strokeWidth={1.75} aria-hidden="true" /> Markeer als verstuurd
                </Button>
              )}
            </>
          ) : (
            <>
              <p className={styles.text}>
                {hasEmail
                  ? "De klant krijgt een e-mail met een link naar de factuur."
                  : "Deze klant heeft geen e-mailadres. Deel de link hieronder zelf."}
              </p>
              <Button
                loading={sending}
                disabled={paying}
                onClick={() =>
                  startSend(async () => {
                    const r = await sendInvoice(id);
                    setError(r.error);
                    setPaidOk(false);
                    if (r.ok) {
                      setSent({ emailed: r.emailed, emailNote: r.emailNote });
                      if (r.emailed) toast({ type: "success", title: "Factuur verstuurd", description: "De klant heeft een e-mail gekregen." });
                    } else setSent(undefined);
                  })
                }
              >
                <Send size={16} strokeWidth={1.75} aria-hidden="true" /> {status === "sent" ? "Opnieuw versturen" : "Factuur versturen"}
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            loading={paying}
            disabled={sending || marking}
            onClick={() =>
              startPay(async () => {
                const r = await markInvoicePaid(id);
                setError(r.error);
                setSent(undefined);
                setPaidOk(!!r.ok);
                if (r.ok) toast({ type: "success", title: "Factuur gemarkeerd als betaald" });
              })
            }
          >
            <Check size={16} strokeWidth={1.75} aria-hidden="true" /> Markeer als betaald
          </Button>
        </>
      )}
      {error && <p role="alert" className={ui.error}>{error}</p>}
      {sent && (
        <p role="status" className={sent.emailed ? ui.success : styles.text}>
          {sent.emailed && <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
          {sent.emailed ? "Factuur verstuurd per e-mail." : (sent.emailNote ?? "Factuur gemarkeerd als verstuurd.")}
        </p>
      )}
      {paidOk && <p role="status" className={ui.success}><Check size={14} strokeWidth={1.75} aria-hidden="true" /> Factuur gemarkeerd als betaald.</p>}

      {link && (
      <div className={styles.linkBox}>
        <span className={styles.linkLabel}>Link voor de klant</span>
        <code className={styles.code}>{link}</code>
        <div className={styles.btnRow}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopyError(false);
                setCopied(true);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => setCopied(false), 1500);
              } catch {
                setCopied(false);
                setCopyError(true);
              }
            }}
          >
            {copied ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={14} strokeWidth={1.75} aria-hidden="true" />}
            {copied ? "Gekopieerd" : "Link kopiëren"}
          </Button>
          <ButtonLink href={link} variant="ghost" size="sm" target="_blank" rel="noopener noreferrer" aria-label="Openen (opent in een nieuw tabblad)">
            <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" /> Openen
          </ButtonLink>
        </div>
        <p role="status" className={copyError ? ui.error : styles.text}>
          {copyError ? "Kopiëren is niet gelukt. Selecteer de link en kopieer hem zelf." : copied ? "Link gekopieerd." : ""}
        </p>
      </div>
      )}
    </div>
  );
}
