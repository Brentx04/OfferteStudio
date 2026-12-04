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

let nextId = 1;
const newAtom = () => ({ key: nextId++ });

export function NewComponentDialog() {
  const [open, setOpen] = useState(false);
  const [atoms, setAtoms] = useState(() => [newAtom()]);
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
    setAtoms([newAtom()]);
    toast({ type: "success", title: "Component opgeslagen", description: "U kunt het nu op een offerte zetten." });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus size={16} /> Nieuw component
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

          <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "var(--space-3)", minWidth: 0 }}>
            <legend style={{ fontWeight: 500, marginBottom: "var(--space-1)" }}>Atomen</legend>
            <p className={`${ui.muted} ${ui.small}`} style={{ margin: 0 }}>De onderdelen van dit component, elk met een eigen prijs.</p>
            {atoms.map((a, i) => (
              <div key={a.key} className={styles.atomRow}>
                <Input label={i === 0 ? "Atoom" : "Atoom " + (i + 1)} name="atom_name" placeholder="Dekplaatje" />
                <Input label="Artikelnr." name="atom_sku" />
                <Input label="Aantal" name="atom_qty" type="number" min="0.001" step="any" defaultValue="1" />
                <Input label="Prijs (€)" name="atom_price" type="number" min="0" step="0.01" defaultValue="0" />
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
              <Button type="button" variant="secondary" size="sm" onClick={() => setAtoms((l) => [...l, newAtom()])}>
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Atoom toevoegen
              </Button>
            </div>
          </fieldset>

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
