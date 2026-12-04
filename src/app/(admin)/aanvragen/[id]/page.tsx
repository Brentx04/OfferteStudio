import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { quoteStatusLabel, statusLabel, statusTone } from "@/lib/pipeline";
import { quoteNumber } from "@/lib/money";
import { createQuote } from "../actions";

type Req = {
  id: string; title: string; notes: string | null; status: string;
  clients: { name: string; email: string; phone: string | null; address: string | null; vat_number: string | null } | null;
  quotes: { id: string; number: number; status: string; created_at: string }[];
};

export default async function RequestPage({ params }: PageProps<"/aanvragen/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: req } = await supabase
    .from("requests")
    .select("id, title, notes, status, clients(name, email, phone, address, vat_number), quotes(id, number, status, created_at)")
    .eq("id", id)
    .maybeSingle<Req>();
  if (!req) notFound();

  const c = req.clients;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 860 }}>
      <Link href="/aanvragen" style={{ color: "var(--text-secondary)" }}>← Aanvragen</Link>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <h1 style={{ fontSize: 26, fontWeight: 500 }}>{req.title}</h1>
        <Badge tone={statusTone(req.status)}>{statusLabel(req.status)}</Badge>
      </header>

      <section style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 20, display: "grid", gap: 4 }}>
        <strong style={{ fontWeight: 500 }}>{c?.name}</strong>
        <span>{c?.email}</span>
        {c?.phone && <span>{c.phone}</span>}
        {c?.address && <span>{c.address}</span>}
        {c?.vat_number && <span>BTW {c.vat_number}</span>}
        {req.notes && <p style={{ color: "var(--text-secondary)", marginTop: 8 }}>{req.notes}</p>}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ fontSize: 18, fontWeight: 500 }}>Offertes</h2>
          <form action={createQuote.bind(null, req.id)}>
            <Button type="submit">Offerte maken</Button>
          </form>
        </div>
        {req.quotes.length === 0 && <p style={{ color: "var(--text-secondary)" }}>Nog geen offertes voor deze aanvraag.</p>}
        {req.quotes.map((q) => (
          <Link
            key={q.id}
            href={`/offertes/${q.id}`}
            style={{ display: "flex", justifyContent: "space-between", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "14px 20px" }}
          >
            <span style={{ fontWeight: 500 }}>{quoteNumber(q.number, q.created_at)}</span>
            <Badge size="sm">{quoteStatusLabel(q.status)}</Badge>
          </Link>
        ))}
      </section>
    </div>
  );
}
