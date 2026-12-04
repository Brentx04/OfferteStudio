"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { createRequest } from "./actions";

export function NewRequestDialog() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(formData: FormData) {
    setPending(true);
    setError(undefined);
    const res = await createRequest(formData);
    setPending(false);
    if (res.error) return setError(res.error);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus size={16} /> Nieuwe aanvraag
        </Button>
      </DialogTrigger>
      <DialogContent title="Nieuwe aanvraag" description="Een bestaande klant wordt herkend aan het e-mailadres.">
        <form action={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Input label="Titel van de aanvraag" name="title" placeholder="Elektriciteit nieuwbouw" required />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Input label="Naam klant" name="client_name" required />
            <Input label="E-mailadres" name="client_email" type="email" required />
            <Input label="Telefoon" name="client_phone" />
            <Input label="BTW-nummer" name="client_vat" />
          </div>
          <Input label="Adres" name="client_address" />
          <Textarea label="Notities" name="notes" />
          {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuleren</Button>
            <Button type="submit" loading={pending}>Aanvraag opslaan</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
