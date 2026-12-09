"use client";

import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import { AtomRowsEditor, type AtomDraft } from "./new-component-dialog";
import { updateComponent } from "./actions";

type EditableComponent = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  atoms: AtomDraft[];
};

export function EditComponentDialog({ component }: { component: EditableComponent }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const { toast } = useToastStack();

  async function submit(formData: FormData) {
    setPending(true);
    setError(undefined);
    const res = await updateComponent(component.id, formData);
    setPending(false);
    if (res.error) return setError(res.error);
    setOpen(false);
    toast({ type: "success", title: "Component opgeslagen" });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) setError(undefined);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" aria-label={`${component.name} bewerken`}>
          Bewerken
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Component bewerken"
        description="Prijswijzigingen gelden voor nieuwe offertes. Verstuurde offertes behouden hun prijs."
      >
        <form action={submit} className={ui.formStack}>
          <Input label="Naam" name="name" defaultValue={component.name} required />
          <div className={ui.formGrid}>
            <Input label="Categorie" name="category" defaultValue={component.category ?? ""} />
            <Input label="Omschrijving" name="description" defaultValue={component.description ?? ""} />
          </div>

          <AtomRowsEditor initial={component.atoms} />

          {error && <p role="alert" className={ui.error}>{error}</p>}

          <div className={ui.formActions}>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Annuleren
            </Button>
            <Button type="submit" loading={pending}>
              Wijzigingen opslaan
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
