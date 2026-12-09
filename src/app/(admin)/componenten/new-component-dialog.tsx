"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import styles from "./components.module.css";
import { createComponent } from "./actions";

export type AtomDraft = { name: string; sku: string; quantity: string; price: string };

type AtomRow = AtomDraft & { key: number };

let nextId = 1;
const blankAtom = (): AtomRow => ({ key: nextId++, name: "", sku: "", quantity: "1", price: "0" });

// Editable list of atom rows. Owns the row state and renders the named inputs
// (atom_name, atom_sku, atom_qty, atom_price) that the component actions parse.
export function AtomRowsEditor({ initial }: { initial?: AtomDraft[] }) {
  const [atoms, setAtoms] = useState<AtomRow[]>(() =>
    initial && initial.length > 0 ? initial.map((a) => ({ ...a, key: nextId++ })) : [blankAtom()],
  );

  return (
    <fieldset className={styles.atomsFieldset}>
      <legend className={styles.atomsLegend}>Atomen</legend>
      <p className={`${ui.muted} ${ui.small} ${styles.atomsHint}`}>De atomen van dit component, elk met een eigen prijs.</p>
      {atoms.map((a, i) => (
        <div key={a.key} className={styles.atomRow}>
          <Input label={i === 0 ? "Atoom" : "Atoom " + (i + 1)} name="atom_name" placeholder="Dekplaatje" defaultValue={a.name} />
          <Input label="Artikelnr." name="atom_sku" defaultValue={a.sku} />
          <Input label="Aantal" name="atom_qty" type="number" min="0.001" step="any" defaultValue={a.quantity} />
          <Input label="Prijs (€)" name="atom_price" type="number" min="0" step="0.01" defaultValue={a.price} />
          <Button
            type="button"
            variant="ghost"
            aria-label={`Atoom ${i + 1} verwijderen`}
            disabled={atoms.length === 1}
            onClick={() => setAtoms((l) => l.filter((x) => x.key !== a.key))}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="secondary" size="sm" onClick={() => setAtoms((l) => [...l, blankAtom()])}>
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Atoom toevoegen
        </Button>
      </div>
    </fieldset>
  );
}

export function NewComponentDialog() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const { toast } = useToastStack();

  async function submit(formData: FormData) {
    setPending(true);
    setError(undefined);
    const res = await createComponent(formData);
    setPending(false);
    if (res.error) return setError(res.error);
    setOpen(false);
    toast({ type: "success", title: "Component opgeslagen", description: "U kunt het nu op een offerte zetten." });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus size={16} aria-hidden="true" /> Nieuw component
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Nieuw component"
        description="Een component bestaat uit atomen. Die maak je hier meteen aan."
      >
        <form action={submit} className={ui.formStack}>
          <Input label="Naam" name="name" placeholder="Stopcontact" required />
          <div className={ui.formGrid}>
            <Input label="Categorie" name="category" placeholder="Schakelmateriaal" />
            <Input label="Omschrijving" name="description" />
          </div>

          <AtomRowsEditor />

          {error && <p role="alert" className={ui.error}>{error}</p>}

          <div className={ui.formActions}>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Annuleren
            </Button>
            <Button type="submit" loading={pending}>
              Component opslaan
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
