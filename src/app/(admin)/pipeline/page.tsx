import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { eur, quoteNumber, quoteTotals } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import ui from "@/components/ui/ui.module.css";
import { Board, type BoardCard } from "./board";

type Row = {
  id: string; title: string; status: string; position: number; created_at: string;
  clients: { name: string } | null;
  quotes: { number: number; status: string; vat_rate: number; created_at: string; quote_lines: { quantity: number; unit_price: number }[] }[];
};

export default async function PipelinePage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("requests")
    .select("id, title, status, position, created_at, clients(name), quotes(number, status, vat_rate, created_at, quote_lines(quantity, unit_price))")
    .order("position")
    .overrideTypes<Row[]>();

  const cards: BoardCard[] = (data ?? []).map((r) => {
    // The card shows the most recent quote of the request.
    const q = [...r.quotes].sort((a, b) => b.number - a.number)[0];
    return {
      id: r.id,
      title: r.title,
      client: r.clients?.name ?? "",
      status: r.status,
      position: Number(r.position),
      quote: q ? { number: quoteNumber(q.number, q.created_at), status: q.status, total: eur.format(quoteTotals(q.quote_lines, q.vat_rate).incl) } : null,
      createdAt: r.created_at,
    };
  });

  return (
    <div className={ui.page}>
      <PageHeader
        title="Pipeline"
        description="Sleep een aanvraag naar een andere kolom om de stand bij te werken. Met het toetsenbord: spatie om op te pakken, pijltjes om te verplaatsen."
      />
      {error && <p className={ui.error} role="alert">De pipeline kon niet geladen worden. Vernieuw de pagina om het opnieuw te proberen.</p>}
      {!error && cards.length === 0 ? (
        <EmptyState
          title="Nog geen aanvragen"
          description="Voeg een aanvraag toe op de pagina Aanvragen. Ze verschijnt dan hier in de eerste kolom."
        />
      ) : (
        <Board cards={cards} />
      )}
    </div>
  );
}
