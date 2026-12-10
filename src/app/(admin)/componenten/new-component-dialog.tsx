"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Select } from "@/components/arc/select/select";
import { Dialog, DialogContent, DialogTrigger } from "@/components/arc/dialog/dialog";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import ui from "@/components/ui/ui.module.css";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/pricing";
import styles from "./components.module.css";
import { createComponent } from "./actions";

export const GROUP_OPTIONS = [
  { value: "none", label: "Geen groep" },
  { value: "appartementen", label: "Appartementen (kabel inbegrepen)" },
  { value: "industrie", label: "Industrie (kabel apart)" },
];
const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));

type AtomRow = { key: number; category: Category; unit: string };
let nextId = 1;
const blankAtom = (): AtomRow => ({ key: nextId++, category: "materiaal", unit: "st" });

// Quick start rows. The full atom editor (supplier article, manufacturer, subcomponents) is on the detail page.
function AtomRows() {
  const [atoms, setAtoms] = useState<AtomRow[]>(() => [blankAtom()]);
  const patch = (key: number, p: Partial<AtomRow>) => setAtoms((l) => l.map((a) => (a.key === key ? { ...a, ...p } : a)));

  return (
    <fieldset className={styles.atomsFieldset}>
      <legend className={styles.atomsLegend}>Atomen</legend>
      <p className={`${ui.muted} ${ui.small} ${styles.atomsHint}`}>
        De atomen van dit component, elk met een eigen kostprijs. Leveranciersartikelen en subcomponenten voeg je daarna toe.
      </p>
      {atoms.map((a, i) => (
        <div key={a.key} className={styles.quickRow}>
          <input type="hidden" name="atom_category" value={a.category} />
          <input type="hidden" name="atom_unit" value={a.unit} />
          <Select
            label="Categorie"
            value={a.category}
            options={CATEGORY_OPTIONS}
            onValueChange={(v) => patch(a.key, { category: v as Category, unit: v === "arbeid" ? "u" : a.unit === "u" ? "st" : a.unit })}
          />
          <Input label={i === 0 ? "Omschrijving" : `Omschrijving ${i + 1}`} name="atom_name" placeholder="Dekplaatje" />
          <Input label={a.category === "arbeid" ? "Uren" : "Hoeveelheid"} name="atom_qty" inputMode="decimal" defaultValue="1" />
          <Input label="Kostprijs (€)" name="atom_price" inputMode="decimal" defaultValue="0" description={`Per ${a.unit}`} />
          <Input label="Artikelnr." name="atom_sku" />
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
  const [group, setGroup] = useState("none");
  const { toast } = useToastStack();
  const router = useRouter();

  async function submit(formData: FormData) {
    setPending(true);
    setError(undefined);
    const res = await createComponent(formData);
    setPending(false);
    if (res.error || !res.id) return setError(res.error ?? "Opslaan is mislukt.");
    setOpen(false);
    toast({ type: "success", title: "Component opgeslagen", description: "Voeg hier nog leveranciersartikelen of subcomponenten toe." });
    router.push(`/componenten/${res.id}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus size={16} aria-hidden="true" /> Nieuw component
        </Button>
      </DialogTrigger>
      <DialogContent title="Nieuw component" description="Een component bestaat uit atomen. Die maak je hier meteen aan.">
        <form action={submit} className={ui.formStack}>
          <Input label="Naam" name="name" placeholder="Stopcontact" required />
          <div className={ui.formGrid}>
            <Input label="Categorie" name="category" placeholder="Schakelmateriaal" />
            <Select label="Groep" value={group} onValueChange={setGroup} options={GROUP_OPTIONS} />
          </div>
          <input type="hidden" name="group" value={group} />
          <Input label="Omschrijving" name="description" />

          <AtomRows />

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
