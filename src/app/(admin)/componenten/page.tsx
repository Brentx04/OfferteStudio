import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { eur } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { NewComponentDialog } from "./new-component-dialog";
import { EditComponentDialog } from "./edit-component-dialog";
import { DeleteButton } from "./delete-button";
import styles from "./components.module.css";

type Atom = { id: string; name: string; sku: string | null; unit_price: number; quantity: number; position: number };
type Row = { id: string; name: string; description: string | null; category: string | null; atoms: Atom[] };

export default async function ComponentsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("components")
    .select("id, name, description, category, atoms(id, name, sku, unit_price, quantity, position)")
    .order("created_at", { ascending: false })
    .overrideTypes<Row[]>();

  const rows = data ?? [];

  return (
    <div className={ui.page}>
      <PageHeader
        title="Componenten"
        description="Wat u op een offerte kunt zetten. Elk component bestaat uit atomen met een eigen prijs."
        action={rows.length > 0 ? <NewComponentDialog /> : undefined}
      />

      {error && <p className={ui.error} role="alert">De componenten konden niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}

      {!error && rows.length === 0 && (
        <EmptyState
          title="Nog geen componenten"
          description="Maak uw eerste component aan, bijvoorbeeld een stopcontact met zijn atomen."
          action={<NewComponentDialog />}
        />
      )}

      {rows.map((c) => {
        const atoms = [...c.atoms].sort((a, b) => a.position - b.position);
        const total = atoms.reduce((s, a) => s + Number(a.unit_price) * Number(a.quantity), 0);
        return (
          <section key={c.id} className={styles.card} aria-labelledby={`c-${c.id}`}>
            <div className={styles.head}>
              <div>
                <div className={styles.titleRow}>
                  <h2 className={styles.name} id={`c-${c.id}`}>{c.name}</h2>
                  {c.category && <Badge size="sm">{c.category}</Badge>}
                </div>
                {c.description && <p className={styles.desc}>{c.description}</p>}
              </div>
              <div className={styles.side}>
                <div className={styles.totalWrap}>
                  <span className={styles.total}>{eur.format(total)}</span>
                  <span className={styles.totalLabel}>per component</span>
                </div>
                <EditComponentDialog
                  component={{
                    id: c.id,
                    name: c.name,
                    description: c.description,
                    category: c.category,
                    atoms: atoms.map((a) => ({
                      name: a.name,
                      sku: a.sku ?? "",
                      quantity: String(Number(a.quantity)),
                      price: String(Number(a.unit_price)),
                    })),
                  }}
                />
                <DeleteButton id={c.id} name={c.name} />
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Atoom</th>
                    <th scope="col">Artikelnr.</th>
                    <th scope="col" className={styles.right}>Aantal</th>
                    <th scope="col" className={styles.right}>Prijs</th>
                  </tr>
                </thead>
                <tbody>
                  {atoms.map((a) => (
                    <tr key={a.id}>
                      <td>{a.name}</td>
                      <td className={styles.sku}>{a.sku ?? ""}</td>
                      <td className={styles.right}>{Number(a.quantity)}</td>
                      <td className={styles.right}>{eur.format(Number(a.unit_price))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
