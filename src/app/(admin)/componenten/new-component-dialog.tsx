"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { createComponent } from "./actions";

let nextId = 1;
const newAtom = () => ({ key: nextId++ });

export function NewComponentDialog() {
  const [open, setOpen] = useState(false);
  const [atoms, setAtoms] = useState(() => [newAtom()]);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(formData: FormData) {
    setPending(true);
    setError(undefined);
    const res = await createComponent(formData);
    setPending(false);
    if (res.error) return setError(res.error);
    setOpen(false);
    setAtoms([newAtom()]);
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
        <form action={submit} style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Input label="Naam" name="name" placeholder="Stopcontact" required />
          <Input label="Categorie" name="category" placeholder="Schakelmateriaal" />
          <Input label="Omschrijving" name="description" />

          <fieldset style={{ border: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
            <legend style={{ fontWeight: 500, marginBottom: 8 }}>Atomen</legend>
            {atoms.map((a, i) => (
              <div
                key={a.key}
                style={{ display: "grid", gridTemplateColumns: "2fr 1fr 80px 100px auto", gap: 8, alignItems: "end" }}
              >
                <Input label={i === 0 ? "Atoom" : "Atoom " + (i + 1)} name="atom_name" placeholder="Dekplaatje" />
                <Input label="Artikelnr." name="atom_sku" />
                <Input label="Aantal" name="atom_qty" type="number" min="0.001" step="any" defaultValue="1" />
                <Input label="Prijs (€)" name="atom_price" type="number" min="0" step="0.01" defaultValue="0" />
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Atoom verwijderen"
                  disabled={atoms.length === 1}
                  onClick={() => setAtoms((l) => l.filter((x) => x.key !== a.key))}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            ))}
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={() => setAtoms((l) => [...l, newAtom()])}>
                <Plus size={14} /> Atoom toevoegen
              </Button>
            </div>
          </fieldset>

          {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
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
