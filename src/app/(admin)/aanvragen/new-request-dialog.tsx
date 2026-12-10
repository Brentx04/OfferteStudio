"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import { WORK_TYPES } from "@/lib/work-types";
import { createRequest } from "./actions";
import s from "./requests.module.css";

export function NewRequestDialog() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const { toast } = useToastStack();

  async function submit(formData: FormData) {
    setPending(true);
    setError(undefined);
    const res = await createRequest(formData);
    setPending(false);
    if (res.error) return setError(res.error);
    setOpen(false);
    toast({ type: "success", title: "Aanvraag opgeslagen", description: "Ze staat bovenaan de lijst en in de pipeline." });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Nieuwe aanvraag
        </Button>
      </DialogTrigger>
      <DialogContent title="Nieuwe aanvraag" description="Een bestaande klant wordt herkend aan het e-mailadres.">
        <form action={submit} className={ui.formStack}>
          <Input label="Titel van de aanvraag" name="title" placeholder="Elektriciteit nieuwbouw" required />
          <div className={ui.formGrid}>
            <Input label="Naam klant" name="client_name" required />
            <Input label="E-mailadres" name="client_email" type="email" autoComplete="off" required />
            <Input label="Telefoon" name="client_phone" type="tel" />
            <Input label="BTW-nummer" name="client_vat" />
          </div>
          <Input label="Adres" name="client_address" />
          <fieldset className={s.types}>
            <legend className={s.typesLegend}>Soort werk</legend>
            <div className={s.typesGrid}>
              {WORK_TYPES.map((t) => (
                <Checkbox key={t.value} name="work_types" value={t.value} label={t.label} />
              ))}
            </div>
          </fieldset>
          <Textarea label="Notities" name="notes" description="Wat vraagt de klant? Enkel zichtbaar voor u." />
          {error && <p role="alert" className={ui.error}>{error}</p>}
          <div className={ui.formActions}>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuleren</Button>
            <Button type="submit" loading={pending}>Aanvraag opslaan</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
