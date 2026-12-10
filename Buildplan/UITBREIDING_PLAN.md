# Uitbreiding 9 december: werkplan en gedeelde afspraken

Bron: `Briefing_Offertestudio_Brent_Uitbreiding_ElectroTechnics_09122026.pdf`. Prototype: het doel is de structuur valideren. Alleen fictieve testdata (map `Demo_ElectroTechnics_testdata`, prijzen met artikelnummer `DEMO-`).

## Wat al klaar is (fundament, niet opnieuw bouwen)

- **Datamodel** `supabase/migrations/20261210090000_calculatie_model.sql` (toegepast op de testdatabase):
  - `suppliers` (Cebeo = code `CEBEO`, adapter `cebeo`), `supplier_articles` (artikelnummer, omschrijving, fabrikant, eenheid, `price` = netto-inkoopprijs, `price_date`, `source`).
  - `atoms`: + `category` (`materiaal|arbeid|onderaanneming|materieel`), `unit`, `manufacturer`, `supplier_id`, `supplier_article_id`. `unit_price` = eigen kostprijs. Een arbeidsatoom = category `arbeid`, `quantity` in uren, prijs 0 = uurtarief uit instellingen.
  - `components`: + `catalog_group` (`appartementen|industrie`). `component_children` (parent, child, quantity): max. twee niveaus (trigger).
  - `company_settings`: + `labor_rate`, `margin_materiaal|arbeid|onderaanneming|materieel` (%).
  - `quotes`: + `version`, `previous_version_id`, `kind` (`basis|meerwerk`), `project_id`, `created_by`, `margin_*` (null = standaard), `total_excl_vat` + `rounding` (snapshot bij verzenden).
  - `quote_lines`: `quantity` en `unit_price` mogen null; + `line_type` (`titel|tekst|open|component|leveranciersartikel|vrije_prijs`), `parent_line_id`, `depth`, `position_code`, `own_position`, `unit`, `meetcode`, `source_row`, `import_id`, `supplier_article_id`, `sourcing` (`intern|extern`), `external_supplier`, `price_request_status` (`te_vragen|gevraagd|ontvangen`), `external_amount`, `external_document_id`, `cost_materiaal|arbeid|onderaanneming|materieel` (kost per eenheid), `labor_hours` (per eenheid). `unit_price` = verkoopprijs per eenheid.
  - `request_documents` (dossier: `kind` lastenboek, meetstaat, plan, eendraadschema, leveranciersofferte, ander; `storage_path` in bucket `dossiers`, privé, 50 MB per bestand), `meetstaat_imports` (mapping jsonb).
  - `projects` (number, request, name, status, `base_quote_id`), `progress_statements` (project, number, kind `meetstaat|meerwerk`, `period` = 1e van de maand, status `concept|ingediend|goedgekeurd|afgekeurd`, `public_token`, approval velden), `progress_lines` (planned_qty, unit_price, previous_qty, current_qty), `invoices`: `quote_id` mag null, + `kind` (`voorschot|vordering`), `project_id`, `progress_statement_id`, `paid_at`; `invoice_lines`. `technical_sheets` (alleen model).
- **Parser** `src/lib/meetstaat/parse.ts`: `parseMeetstaat(grid, mapping)`, `suggestMapping(grid)`, `colLetter/colIndex`. `src/lib/meetstaat/read-xlsx.ts` (server): `readWorkbook(bytes)` → sheets met grid. Getest: `node scripts/check-meetstaat.mjs` (beide demo-meetstaten 100% gelijk aan de verwachte csv).
- **Prijzen** `src/lib/pricing.ts` (puur): `componentCost`, `salePrice`, `roundQuoteTotal` (hele euro, vanaf 0,5 naar boven), `quoteMargins`, `isFilled`, `CATEGORY_LABEL`. `src/lib/calc/server.ts`: `loadCatalog`, `priceLine`, `recalcQuote(db, quoteId)`, `recalcAffectedDrafts(db, {componentIds, supplierArticleIds})`. Verstuurde offertes worden nooit herberekend.
- **Democatalogus** `supabase/seed-calculatie.mjs`: 31 nep-Cebeo-artikels, 20 componenten met atomen en arbeid, 2 geneste pakketten.

## Afspraken voor alle taken

- Lees `AGENTS.md`, de Arc-skill (`.claude/skills/arc/`) en voor UI de impeccable-skill (`.claude/skills/impeccable/SKILL.md`, `reference/operate.md`, `reference/craft-floor.md`; launcher niet gebruiken). Admin-copy Nederlands, je-vorm, sentence case, geen em dashes. Klantcopy u-vorm.
- Server actions: eerst `getUser()`-check, dan UUID-validatie, RLS-client (`@/lib/supabase/server`). Service-role alleen op publieke tokenroutes.
- Geen schemawijzigingen zelf uitvoeren: heb je een kolom nodig, meld `needs-schema: <sql>` in je rapport.
- Geen commits, geen `next build`/`next dev` (de dispatcher draait de gates). Check met `npx.cmd tsc --noEmit` en `npx.cmd eslint <bestanden>`.
- Bewerk alleen de bestanden van je taak.
