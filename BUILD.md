# BUILD.md: Offertestudio

Mimic of a real construction client project. Quotes are built from components, sent to the client by email, and followed up in a kanban pipeline.
Source: `Buildplan/Briefing_Offertestudio_Brent_04122026.pdf` (4 Dec 2026), extended by `Buildplan/Briefing_Offertestudio_Brent_Uitbreiding_ElectroTechnics_09122026.pdf` (9 Dec 2026, the "uitbreiding").

> **Prototype status.** Roef decided that this build only validates the structure of the calculation, project and invoice flow. It is not the base of the real project. Everything in the app runs on **test data only**: the demo files in `Buildplan/Demo_ElectroTechnics_testdata`, supplier prices invented with article numbers starting with `DEMO-`, and fictional clients on `example.com`. No client documents are used or stored in the repository.

## 1. Context and ground rules

- Owner: Brent Daenen (intern at FYI, student at Hogeschool PXL). Contact at FYI: Dries.
- This is a **mimic**, not a live client environment.
- **Phase 1:** test data, free Supabase account, temporary branding.
- **Phase 2:** real product list from the client (e.g. Niko sockets), final branding, real company details.
- Be careful in the paid FYI environment. Do all development in the free Supabase account first.
- Testing runs on FYI domains (DNS records from Dries by Wed 9 Dec). The email flow is tested like in the PXL OpenStage project.
- Temporary branding: light-red accent colour, logo is a red square with "Electro" over "Technics" in black. Address and VAT number are invented until Dries delivers real ones.

## 2. Tech stack

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router, TypeScript) |
| Design system | UIARC.dev (Arc UI), free MIT items only. Installed with the shadcn CLI into `src/components/arc/` |
| Database, auth, storage | Supabase (free account first, paid FYI environment later) |
| Email | SMTP through nodemailer (for example Gmail with an app password) when configured, else Resend |
| PDF | Browser print of the same A4 HTML renderer used on screen (decided, see section 7). No PDF library. |
| Theming | Light and dark mode, accent colour as a design token |

## 3. Domain model

**Component** (e.g. "Stopcontact") consists of one or more **atoms** (e.g. dekplaatje, potje, stekkerdoos). Atoms never exist on their own: they are created together with their component and deleted with it.

Proposed tables (Supabase / Postgres):

- `components`: id, name, description, category, created_at
- `atoms`: id, component_id (NOT NULL, FK, `on delete cascade`), name, unit_price, quantity, sku
- `clients`: id, name, email, phone, address, vat_number
- `requests`: id, client_id, status (the 9 pipeline columns), position, notes, created_at
- `quotes`: id, request_id, number, status, vat_rate, public_token (unguessable), sent_at, valid_until
- `quote_lines`: id, quote_id, component_id, quantity, price snapshot (so later price changes don't alter sent quotes)
- `invoices`: id, quote_id, number, amount (10% of the quote total), vat_rate, status, sent_at
- `messages`: id, quote_id, type (`question` / `rejection` / `revision_request`), body, read, created_at
- `notifications`: id, type, ref_id, read, created_at (admin in-app)
- `company_settings`: name, address, vat_number, logo, accent colour (so final branding is a data change, not a code change)

Added by the uitbreiding (migrations `20261209120000`, `20261210090000`, `20261210150000`, see section 5b and 5c):
- `requests.work_types` (enum array `work_type`: elektriciteit, verwarming, sanitair, airco_warmtepompen, ventilatie, zonnepanelen, andere), edited on `/aanvragen/[id]`.
- `suppliers`, `supplier_articles`: supplier catalogue with net purchase prices.
- `atoms` gain `category`, `unit`, `manufacturer`, `supplier_id`, `supplier_article_id`; `components` gain `catalog_group`; `component_children` nests components (max two levels).
- `company_settings` gains `labor_rate` and `margin_materiaal|arbeid|onderaanneming|materieel`.
- `quotes` gain `version`, `previous_version_id`, `kind` (`basis|meerwerk`), `project_id`, `created_by`, `margin_*`, `total_excl_vat`, `rounding`.
- `quote_lines` gain line type, hierarchy, post number, meetstaat source, pricing source (`sourcing` intern or extern) and cost columns per category; `quantity` and `unit_price` may be null.
- `request_documents` (dossier files), `meetstaat_imports` (the mapping used per import).
- `projects` (unique per request), `progress_statements`, `progress_lines`, `invoice_lines`; `invoices` gain `kind` (`voorschot|vordering`), `project_id`, `progress_statement_id`, `paid_at`, and `quote_id` may be null.
- `technical_sheets`: data model only, no screen.
- Storage bucket `dossiers` (created by the migration).

Rules:
- An atom insert without a component is impossible (NOT NULL FK). The "new component" form creates the component and its atoms in one transaction (the `create_component` RPC).
- Components are editable. Editing replaces the atoms with compensation in code, not in one transaction: the new atoms are inserted first, then the old ones are deleted, and if the delete fails the new atoms are removed again (best effort). A transactional version would need an RPC, which is a migration (see open points for phase 2).
- Prices are snapshotted on the quote line when a quote is made.
- RLS on every table. Admin access via authenticated role. The public quote page only goes through a token-scoped server route, never direct table access from the browser.

## 4. Pipeline (kanban)

Columns, in order:

1. Nieuwe aanvraag
2. Te contacteren
3. Gecontacteerd
4. Offerte op te maken
5. Offerte opgemaakt niet verstuurd
6. Offerte verstuurd
7. Wachten
8. Goedgekeurd
9. Afgekeurd

Behaviour:
- Drag and drop between columns, with order persisted per column.
- Automatic moves: sending a quote moves the card to *Offerte verstuurd*. Approve moves to *Goedgekeurd*. Reject and confirm moves to *Afgekeurd*. A revision request moves to *Te contacteren* (plus an admin notification).
- Card shows client, quote number, total, age.
- Multi-select: each card and each column head has a checkbox (shift-click selects a range, Esc clears). A bulk bar moves the selected cards to any column in one go; they land at the bottom of that column. Server action `moveRequests(ids, status)` in `src/app/(admin)/pipeline/actions.ts` (max 200 ids, UUID-validated, returns the positions of the ids that succeeded so a partial failure never leaves the board out of sync).
- Search on client, title and quote number. While a search is active, dragging is paused (positions computed from a filtered column would be wrong); moving then works through the selection.
- The same bulk move and a manual status select are available on `/aanvragen` and `/aanvragen/[id]`, so the status can be changed without dragging.

## 4b. Lists, search and inbox

- Every list page uses one toolbar (`src/components/ui/list-toolbar.tsx`): search field first, filters next to it, a live result count under it. Search is client-side on the already loaded rows (`src/lib/search.ts`, accent- and case-insensitive, every word must match).
- Filters that are worth sharing live in the URL: `/aanvragen?q=&status=` and `/facturen?q=&status=&sort=`. They are written with `history.replaceState`, so typing never triggers a server request.
- `/aanvragen`: search (title, client, e-mail, quote number), status filter with counts, multi-select with bulk status change.
- `/componenten`: search (name, description, category, atom name, SKU) and a category filter.
- `/facturen`: totals on top (outstanding, paid, count), search, status filter (created, sent, paid) and sort (date, amount).
- `/inbox`: grouped per request (`src/lib/inbox.ts`). Each notification is paired with its message (same quote, same type, created within seconds), so a question or rejection reason shows once, in time order, under its request. Search, an "Ongelezen" filter and a "Markeer als gelezen" per request (`markRequestRead`).

## 5. Quote flow

### Admin side
1. Create or open a request, then "make a quote".
2. Quote builder: add components from the inventory (their atoms are expanded as sub-lines), set quantities, VAT rate, validity, intro text.
3. Document editor: quote layout is editable and follows the client house style (logo, accent colour, address, VAT number from `company_settings`).
4. Preview as PDF.
5. Send: e-mail with a button to the browser link (`/q/[token]`). The builder has three tabs: Calculatie, Document and Versturen.

### Client side: `/q/[token]`
- **Left:** PDF view with vertically scrolling pages.
- **Right:** floating block with company name, price excl. VAT, VAT percentage, price incl. VAT.
- Three actions:
  1. **Approve:** server creates an invoice for 10% of the (rounded) total and emails it. The pipeline moves to *Goedgekeurd*. The quote is also put in a project (section 5c).
  2. **I have a question:** modal with text field and send button. Lands in the admin inbox in the app (`messages` + notification).
  3. **Reject:** optional reason. Then either *confirm* (moves to *Afgekeurd*) or *request an adjusted quote*. The request sends the client a confirmation email, creates an admin notification ("contact the client"), and moves the card to *Te contacteren*.
- Page must be idempotent: approving twice does not create two invoices.

## 5b. Calculation model (uitbreiding)

All of this is built as a prototype on test data (see the note at the top). The pure pricing maths is in `src/lib/pricing.ts`; the database-bound part is in `src/lib/calc/server.ts`.

### Meetstaat import

- A meetstaat (`.xlsx`) is uploaded as a dossier document on `/aanvragen/[id]`, then imported on `/aanvragen/[id]/meetstaat` ("Meetstaat importeren"). Only `.xlsx` is read (`src/lib/meetstaat/read-xlsx.ts`, server side).
- The column **mapping is chosen per import**. `suggestMapping()` proposes one from the column headers (header row, position, description, quantity, unit, meetcode, unit price, optional level column), the person corrects it in the wizard, and the mapping is stored in `meetstaat_imports.mapping`.
- Parser rules (`parseMeetstaat()` in `src/lib/meetstaat/parse.ts`), valid for the two layouts in the demo data:
  - **Position** = the last position column that holds a post number. Text in a position column counts as description.
  - **Description** = the description columns joined with " / " (identical texts are kept once).
  - A row **without its own post number inherits** the number of the post above it.
  - **Pro memorie (PM)** = meetcode or unit `P.M.`, or a quantity of "-". These lines carry no quantity and no price.
  - **Titles** = rows without a quantity. **Totals at the bottom** (titles after the last real line) are dropped.
  - **Hierarchy** comes from the mapped level column (layout A) or else from the depth of the post number ("71.11.100." is depth 3). A row without its own number sits one level below the post it inherits from.
- Verified by `node scripts/check-meetstaat.mjs`: it runs the suggested mapping on both demo sheets and compares them with the expected CSVs. `node scripts/check-pricing.mjs` checks 21 pricing rules the same way. Result: **71 of 71** lines match for layout A (`DEMO_MS_Elektriciteit_Residentie_Wilgenhof_layoutA.xlsx`) and **86 of 86** for layout B (`DEMO_MS_Elektriciteit_Kantoorgebouw_Demohof_layoutB.xlsx`).
- **Quote versions:** see "Quote versions" below. Every import creates a **new quote version** (`quotes.version` + 1, `previous_version_id` points to the latest earlier quote of the request). Margins are copied from the company defaults. The request moves to *Offerte op te maken* only if it was still in one of the first three columns. Lines that already carry a unit price in the sheet become `vrije_prijs`, the rest `open`.

### Quote versions

- A new import creates a new version. Besides that, "Nieuwe versie maken" on a quote that is sent, has a revision request or was rejected (`createNewVersion`, `version-actions.ts`) copies the quote, its lines and its margins into a new draft with the next version number and `previous_version_id`, and recalculates it with the **current catalogue**. The old version stays untouched.
- The quote page lists the versions, and an older version shows "Vervangen door versie N". On `/aanvragen/[id]` older versions are shown dimmed.
- The client page `/q/[token]` of an old version shows a notice and **hides its actions** as soon as a newer version has been sent (a draft does not count).

### Line types and status

- Line types (`quote_lines.line_type`): `titel`, `tekst` (pro memorie), `open` (no price yet), `component`, `leveranciersartikel`, `vrije_prijs`.
- A line is **empty or filled** (`isFilled()` in `pricing.ts`): titles, pro memorie and open lines are not filled; a priced line is; an external line is filled once an amount is received. The calculation table (`/offertes/[id]`) shows a counter "x van y lijnen nog leeg", a filter (alle, leeg, ingevuld, extern) and bulk assignment of one component to several lines.
- **Sending is blocked** while a line with a quantity has no price. Pro memorie and titles never block it.

### Components and atoms

- A component has atoms and optionally subcomponents (`component_children`, quantity per child). Each atom has a **cost price** (`unit_price`), a **category** (`materiaal`, `arbeid`, `onderaanneming`, `materieel`), a unit and a manufacturer.
- A **labour atom** has category `arbeid` and its quantity is in **hours**. Without its own price it is valued at the hourly rate `company_settings.labor_rate`.
- An atom can link to a **supplier article**. **The supplier article price wins** over the atom's own cost price.
- **Groups:** `catalog_group` is `appartementen` or `industrie` (filterable on `/componenten`).
- **Nesting is at most two levels**, enforced by the database trigger `check_component_depth` (a subcomponent cannot hold components, a parent cannot become a child). `componentCost()` also guards against loops.
- Editing a component happens on `/componenten/[id]` (`saveComponent` writes the new rows before it removes the old ones).

### Margins, rounding and recalculation

- Margins per category: company defaults in `company_settings` (`margin_*`, edited on `/instellingen`) and a **copy per quote** (`quotes.margin_*`, edited in the margins form of the quote; null means the company default). Sale price per unit = cost per category times (1 + margin of that category).
- Each priced line stores its cost split per category (`cost_*`), its labour hours per unit and its sale price (`unit_price`).
- **Rounding:** when a quote is sent, the excl. VAT total is rounded to a **whole euro, 0.5 and up rounds up** (`roundQuoteTotal()`). The rounded total is stored as snapshot in `quotes.total_excl_vat`, the difference in `quotes.rounding`. VAT is calculated on the rounded total, and the 10% advance as well (`quoteExclBasis()` in `src/lib/money.ts`).
- **Recalculation:** after a price change of an atom, a component or a supplier article (saving a component, an inline article price, a price list import, a Cebeo refresh) the **draft** quotes that use it are recalculated (`recalcAffectedDrafts()`, also through a parent component). **Sent quotes never change.** A margin change on a draft recalculates that quote.

### Supplier articles, import and Cebeo

- `/leveranciers`: per supplier a searchable article list with an inline price edit, plus "Prijslijst importeren" (CSV or Excel, max 4 MB, columns artikelnummer, omschrijving, fabrikant, eenheid, prijs, datum; existing article numbers get the new price). Cebeo is seeded as the first supplier.
- Every supplier sits behind the `SupplierAdapter` interface in `src/lib/suppliers/`; `suppliers.adapter` (`import` or `cebeo`) picks the implementation. The import adapter has nothing to fetch remotely.
- **Cebeo adapter** (`src/lib/suppliers/cebeo.ts`): XML over HTTP POST, version 2.0.0. Server-only environment variables `CEBEO_CUSTOMER_NUMBER`, `CEBEO_USERNAME`, `CEBEO_PASSWORD` and optionally `CEBEO_ENDPOINT`. It is **inactive until the key exists**: without the three credentials `isConfigured()` is false, "Prijzen vernieuwen" answers that the key is missing and nothing is ever sent to Cebeo. **The XML element names are unverified**: Cebeo's schema pages answered 403 without a key, so the message shape is modelled from the public overview. `buildPriceRequestXml()` and `parsePriceResponseXml()` are the only two places to check once the key arrives.

### Internal and external lines

- A line is **intern** (priced from a component, a supplier article or a free price) or **extern** (sourcing `extern`): the price comes from a supplier or subcontractor.
- An external line records the supplier name, a **request status** (`te_vragen`, `gevraagd`, `ontvangen`), the **received amount** (total for the line) and optionally the uploaded **supplier quote PDF** (dossier document kind `leveranciersofferte`). Until the amount is received the line stays open.
- The received amount is booked as category `onderaanneming`, so the **onderaanneming margin** applies to it.

### Dossier documents

- Per request, `/aanvragen/[id]` holds the dossier: lastenboek, meetstaat, plan, eendraadschema, leveranciersofferte, ander.
- Files live in the Supabase Storage bucket **`dossiers`** (private, created by the migration). Limit **50 MB per file**, which is the limit of the free plan.
- Uploads use **signed upload URLs** and go from the browser straight to storage: **file bytes never pass through a server action**. Downloads use a signed URL that is valid for 60 seconds.

## 5c. Projects, progress statements and invoices

- An **approved quote becomes a project**. Approval on `/q/[token]` calls `linkQuoteToProject()`; an admin can also use "create project" for an approved quote. The **first** approved quote of a request creates the project and is its base quote (`kind basis`); **later** approved quotes of the same request are attached to that project as **meerwerk** (`kind meerwerk`). There is one project per request (unique index from migration `20261210150000`). Project numbers read `PRJ-YYYY-NNNN`.
- **Progress statements** (vorderingsstaten) are made per **month** and per **kind**: `meetstaat` (from the base quote) or `meerwerk` (from the approved meerwerk quotes). The period is the first day of the month. Titles, text lines and lines without a quantity or price are not on the statement.
- Columns per line: planned quantity, unit price, **previous** quantity, **current** quantity, with totals and a flag when the cumulative quantity exceeds the planned one.
- **previous_qty is cumulative over approved statements only**, of the same kind and with a lower number. It is recomputed before a concept is submitted or approved.
- **One open statement per kind:** a new statement can only be created when the previous one of that kind is approved (no concept or submitted one left).
- Flow: concept, ingediend, then goedgekeurd or afgekeurd. A rejected or submitted statement can be reopened as concept. Only a concept can be deleted.
- **Approval has two methods, both built, because the real method is still to be confirmed:**
  1. **Browser link** `/v/[token]` (public, 64-hex token, server actions with the service-role client): the client approves or rejects (a note is required for a rejection). A notification lands in the inbox. The link is copied by the admin; the statement itself is not e-mailed. The admin gets an in-app notification on approval or rejection.
  2. **Upload** of the approved, signed statement as a dossier document (`approveByUpload`): the statement becomes approved with method `upload`.
- A statement can be printed as A4 on `/projecten/[id]/vorderingsstaten/[sid]/afdruk` (browser print, landscape, with a signature block).
- **Invoice only from an approved statement** (`createInvoiceFromStatement`): kind `vordering`, one invoice per statement (unique), one `invoice_lines` row per line with a current quantity above zero, VAT rate of the base quote. A statement invoice is sent to the client like the advance invoice ("Versturen" on `/facturen/[id]`, mail with a button): the client page is `/v/[token]/factuur` (token of the statement), and the printable statement, which is the PDF attachment, is a link on that page (`/v/[token]/afdruk`, "Vorderingsstaat bekijken (PDF)"). The admin can still print both from `/facturen/[id]` and mark the invoice as sent by hand.
- The **10% advance flow stays as it was** (section 5), calculated on the **rounded** total of the quote. It is **not deducted** from statement invoices: that is an open question.

## 6. Email (SMTP or Resend)

Templates, in the house style:
- Quote sent (button to browser link)
- Invoice (10%) after approval
- Confirmation to client after an adjusted-quote request
- Optional: admin notification mail for questions and requests

Implementation (`src/lib/email.ts`, `src/lib/invoice-email.ts`):
- Every send goes through `sendEmail()` in `src/lib/email.ts`. **SMTP via nodemailer wins over Resend** when `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS` are all set (Gmail: `smtp.gmail.com`, port 465 with TLS, a 16-character app password; `SMTP_PORT` defaults to 465, other ports use STARTTLS). Otherwise Resend is used when `RESEND_API_KEY` is set. With neither, nothing is sent (a warning is logged) and the app shows the client link so the admin can share it by hand.
- Sender with SMTP: `company_settings.name <SMTP_USER>`, or `SMTP_FROM` when set (Gmail only sends from the account itself or a verified alias). `EMAIL_FROM` applies to Resend only, with the display name taken from `company_settings.name` as fallback.
- SMTP has no idempotency of its own: the idempotency key is remembered in memory, so a double click or retry within the same server process sends nothing twice (it resets on restart). Resend gets the key as its own idempotency key.
- House style: one shared layout, `buildEmail()` in `src/lib/email.ts` (table based, inline styles, 600 px). Parts: preheader, kicker, title, highlight number, facts, quote, button, fallback link and a plain-text version generated from the same content.
- Mails: quote sent, advance invoice, statement invoice, revision confirmation to the client, and admin notifications.
- Idempotency keys: `quote-sent/{quoteId}`, `invoice/{invoiceId}`, `invoice-resend/{invoiceId}/{timestamp}` (the admin can deliberately resend an invoice, so that key is unique per attempt) and `revision-confirmation/{quoteId}`.
- **Admin notifications** (`src/lib/notify.ts`, `notifyAdmin()`): always an in-app notification (`/inbox`); a mail only when `ADMIN_NOTIFY_EMAIL` is set, and only to that address. The company address in `company_settings` is never used (it is a real company, test data must not reach it). Used for client questions, quote decisions, revision requests and progress statement approvals and rejections (`/v/[token]`, with the client's remark).

Setup order:
1. Develop with Gmail SMTP and an app password, or with Resend's test sender / a test inbox, using the approach from the PXL OpenStage project.
2. After 9 Dec: add the FYI domain and its DNS records (SPF, DKIM, return path) and verify.
3. After the call with Dries: move to the paid FYI environment.

## 7. Documents (quotes and invoices)

- Editable: structured blocks (header, lines, totals, terms) with editable text, not a fixed template. The quote builder has a live document editor (`src/app/(admin)/offertes/[id]/doc-editor.tsx`) next to the preview. Quote texts live in `quotes.document` (jsonb).
- House style from `company_settings` and design tokens.
- Quote and invoice share one renderer: `src/components/document/quote-document.tsx`, with `kind` set to `"quote"` or `"invoice"`. The same renderer serves the admin preview, the client page and print.
- **PDF = browser print** of that A4 renderer (`/offertes/[id]/voorbeeld`, `/facturen/[id]/voorbeeld` and the client pages). No server-side PDF generation and no attachment in e-mails; the mail carries a link. This resolves the open PDF question.
- Numbering is sequential and unique, shown as `OFF-YYYY-NNNN` for quotes and `FAC-YYYY-NNNN` for invoices (`src/lib/money.ts`; year from the creation date, counter from the row's `number`).
- Invoice details:
  - Invoice texts (title, intro, terms, footer) and `due_date` live in `invoices.document` (jsonb).
  - Default due date is the creation date plus 14 days, used when `due_date` is not set.
  - The Belgian structured reference (OGM, mod 97) is computed from `invoices.number`, never stored.
  - An invoice is editable only while it has not been sent (status `created`). The update is guarded on that status in the database query.
  - On approval the invoice is mailed automatically when Resend is configured and the status becomes `sent`. Otherwise it stays `created` and the admin sends it later from `/facturen/[id]`. The admin can also mark an invoice as paid there.

## 8. Design and theming

- Arc UI (uiarc.dev) is the base. Install free items only: `npx shadcn@latest add @uiarc/<name>` (the `@uiarc` registry is set in `components.json`). Read the item's Markdown page (`https://uiarc.dev/components/<name>.md`) before using it and only use documented props.
- **Pro items are not used and not reconstructed.** Arc's licence and its own agent rules forbid rebuilding Pro source, including from screenshots. Where Arc has a Pro item we need (e.g. the kanban board), we build our own implementation with our own code (`@dnd-kit`) and plain Arc tokens. If Arc Pro is wanted later, a licence has to be bought (client work is covered by Pro or Team, handover included).
- Tokens: `src/components/arc/foundation.css`, imported once in the root layout. Use semantic tokens (`--background`, `--surface`, `--foreground`, `--text-secondary`, `--border`, `--accent`, `--success`, `--warning`, `--danger`), never raw colours.
- Light and dark mode via `data-theme` on `<html>`, set before paint from localStorage or the system preference. Toggle in `src/components/theme-toggle.tsx`.
- Branding comes from `company_settings` through `getCompany()` (`src/lib/company.ts`). It is a `"use cache"` function tagged `company-settings`; saving on `/instellingen` calls `updateTag("company-settings")` so the change shows immediately. If the row or the database is unavailable it falls back to the defaults.
- The accent colour is a hex value in `company_settings.accent_color`. `accentCss()` turns it into CSS variables (`--accent`, `--accent-strong`, `--accent-subtle`, `--accent-foreground` and control variables, light and dark) that override the Arc accent preset set with `data-accent` on `<html>`. The text colour on the accent is picked by WCAG contrast. Final branding is a data change, not a code change.
- The logo is stored as a data URL in `company_settings.logo_url`, maximum 200 kB (PNG, JPG, WebP or SVG). A storage bucket would need a schema change, so that is left for phase 2. In e-mails the logo only shows when `logo_url` is an `https` URL, because mail clients block data URLs.
- Fallback logo component: `src/components/brand/logo.tsx` (red square, "Electro" over "Technics" in black).
- Copy rules from Arc: sentence case, verbs on buttons, no em dashes, no decorative gradients. Admin copy uses "je", client-facing copy uses "u".
- Small additive Arc edits (no visual change for other callers): `SearchField` clear button label in Dutch, `MetricCard` passes `prefix`, `decimals` and `locale` to its counter, and `FileDropzone` takes an optional `messages` prop so every string (errors, buttons, screen-reader announcements) can be Dutch.
- Installed free items: button, input, textarea, select, combobox, money-input, number-field, dialog, drawer, tabs, switch, toast-stack, badge, card, avatar, empty-state, skeleton, alert, dropdown-menu, tooltip, popover, scroll-area, stepper, segmented-control, sortable-data-table, filter-toolbar, inline-edit, date-picker (+ calendar), user-menu, search-field, breadcrumb, reorderable-list, checkbox, metric-card, timeline, file-dropzone, animated-counter.

## 9. App structure

Routes as built. They are Dutch, which deviates from the English proposal (`/instellingen` instead of `/settings`, `/componenten` instead of `/components`, `/offertes/[id]` instead of `/quotes/[id]`). The admin routes sit in the `(admin)` route group with a shared shell. `/` redirects to `/pipeline`.

```
src/app
  /(admin)                         requires login (see src/proxy.ts)
    /pipeline                      kanban, 9 columns, multi-select and bulk move, search
    /aanvragen                     requests list: search, status filter, bulk status change
    /aanvragen/[id]                request detail, status select, type of work, dossier documents, make a quote
    /aanvragen/[id]/meetstaat      meetstaat import wizard (mapping per import)
    /componenten                   inventory: search, category and group filter, create, delete
    /componenten/[id]              edit a component: atoms, categories, supplier article link, subcomponents
    /leveranciers                  supplier articles, price list import, price refresh (Cebeo)
    /offertes                      all quotes and versions
    /offertes/[id]                 calculation table and document editor (live), margins, send
    /offertes/[id]/voorbeeld       A4 preview, print to PDF
    /projecten                     projects
    /projecten/[id]                project: base and meerwerk quotes, statements, invoices
    /projecten/[id]/vorderingsstaten/[sid]         progress statement editor, submit, approval, invoice
    /projecten/[id]/vorderingsstaten/[sid]/afdruk  A4 print of the statement
    /facturen                      invoices: totals, search, status filter, sort
    /facturen/[id]                 invoice detail, edit texts and due date, send, mark paid
    /facturen/[id]/voorbeeld       A4 invoice preview, print to PDF
    /inbox                         grouped per request: questions, revisions, notifications
    /instellingen                  company settings, hourly rate, default margins, branding, logo, live header preview
  /q/[token]                       public client quote page
  /q/[token]/factuur               public client invoice page
  /v/[token]                       public client progress statement page (approve or reject)
  /v/[token]/factuur               public client statement invoice page
  /v/[token]/afdruk                printable statement (the PDF attachment, as a link)
  /login                           admin login
src/lib
  /supabase                        clients (server, browser, admin)
  notify.ts, format.ts             admin notifications, one date format
  company.ts, document.ts, money.ts, pipeline.ts, quote-data.ts, invoice-data.ts
  pricing.ts, progress.ts, work-types.ts   margins and rounding, statement maths, type of work
  /calc/server.ts                  catalogue loading, line pricing, recalculation of draft quotes
  /meetstaat                       parse.ts (parser, mapping suggestion), read-xlsx.ts
  /suppliers                       adapter interface, import adapter, Cebeo adapter, price list parser
  search.ts, inbox.ts              client-side search, inbox grouping
  email.ts, invoice-email.ts       SMTP/Resend sender, house-style layout, e-mail templates
src/components
  /arc                             installed Arc UI items
  /document/quote-document.tsx     shared quote and invoice renderer
  /brand, /ui                      logo and shared UI parts (list-toolbar, bulk-move-bar, button-link)
supabase
  /migrations                      schema, RLS, grants
  seed.sql                         test data
  seed-demo.mjs                    optional demo data for every screen
  seed-demo-services.mjs           optional demo data for the other services and the type of work
  seed-calculatie.mjs              optional demo catalogue: DEMO- supplier articles, components, nesting
scripts
  check-meetstaat.mjs              checks the meetstaat parser against the expected CSVs
  check-pricing.mjs                checks 21 pricing rules (cost, margins, rounding) with hand-computed cases
```

There are no `/api` route handlers. Everything the proposal listed under `/api` (send quote, approve, question, reject, revision) is a server action (`send-actions.ts` and `actions.ts` next to the pages). The public pages (`/q/[token]`, `/v/[token]`) use the service-role client inside those actions after validating the token; the browser never touches the tables. `src/proxy.ts` makes `/login`, `/q/` and `/v/` public and returns a real 404 for a malformed client link (a token that is not 64 lowercase hex, or `/v/[token]/factuur`), so no database call is needed for it.

Admin access: a single admin user in Supabase Auth, enforced by `src/proxy.ts` (redirect to `/login`) and by a `getUser()` check at the start of every admin server action.

## 10. Milestones

| # | Milestone | Target |
|---|---|---|
| 0 | Repo, Next.js scaffold, UIARC.dev (free), theming, free Supabase project, env setup. **Done** | Fri 4 Dec |
| 1 | Schema, RLS, grants, seed test data (components + atoms, clients). **Done**, applied to the free project via MCP | Fri 4 Dec |
| 2 | Inventory UI: list, create and edit component with atoms. **Done** | Mon 7 Dec |
| 3 | Quote builder and document editor, PDF preview (browser print). **Done** | Tue 8 Dec |
| 4 | Client page `/q/[token]` with floating price block. **Done** | Tue 8 Dec |
| 5 | Three client actions, invoice at 10%, notifications, inbox. **Done** (plus invoice pages, `/facturen` and `/instellingen`) | Wed 9 Dec |
| 6 | Kanban pipeline with automatic moves. **Done** | Wed 9 Dec |
| 7 | Resend flow on FYI domain (needs DNS from Dries, 9 Dec). **Waiting** on DNS and Resend domain verification; the e-mail code is done | Thu 10 Dec |
| 8 | Call with Dries: move to paid FYI environment, Resend domain, Supabase config | Next week (Wed, time TBC) |
| 9 | Phase 2: import the real product list, final branding and company details | After Dries delivers |
| U1 | Uitbreiding 1: dossier documents in Supabase Storage, type of work on a request. **Done** (prototype) | 9-10 Dec |
| U2 | Uitbreiding 2: meetstaat import with mapping per import, versions, line types and status. **Done** (prototype) | 10 Dec |
| U3 | Uitbreiding 3: components and atoms with cost price, categories, labour in hours, nesting, groups. **Done** (prototype) | 10 Dec |
| U4 | Uitbreiding 4: margins per category, rounding to whole euros, recalculation of drafts. **Done** (prototype) | 10 Dec |
| U5 | Uitbreiding 5: supplier articles, price list import, Cebeo adapter (inactive until the key exists). **Done** (prototype) | 10 Dec |
| U6 | Uitbreiding 6: internal and external lines with request status, amount and quote PDF. **Done** (prototype) | 10 Dec |
| U7 | Uitbreiding 7: projects, progress statements with two approval methods, invoice from an approved statement. **Done** (prototype) | 10 Dec |

Dates other than the briefing's are my proposal and can move.

## 11. Open questions for Dries

- ~~PDF approach: generated server-side file, or HTML rendered as a paged view?~~ Decided: paged A4 HTML view, PDF through browser print.
- Is the 10% invoice a down payment invoice with its own numbering, and does VAT apply on it?
- ~~Does the admin need login (single admin, or multiple users)?~~ Decided for phase 1: single admin with Supabase Auth. Revisit if multiple users are needed.
- Quote validity period and the default VAT rate (21% or 6% for renovation)?
- Real data format for the Niko product list (CSV, API, price list PDF)?
- Exact time of the call next week and what must be ready before it.
- When final branding and company details arrive.

Open questions from the uitbreiding:

- What does the meetcode **SOG** mean? It is not in the demo data and is not interpreted.
- How does the client approve a progress statement in reality: browser link, signed upload, or something else? Both are built.
- Is the 10% advance **deducted** from the statement invoices? Now it is not.
- What are the **real margins** per category and the real hourly rate? The values in the database are invented test values.
- When does the **Cebeo key** arrive (customer number, user name, connection password), so the XML element names can be checked?
- Technical sheets are only modelled (`technical_sheets`), there is no screen. Is it needed?

## Open points for phase 2

- **Peppol** e-invoicing later; the invoices are plain PDF documents for now.
- **AI reading of the lastenboek** (the specification document) later; for now it is only stored in the dossier.
- Cebeo: check `buildPriceRequestXml()` and `parsePriceResponseXml()` against the schema as soon as the key arrives.
- SMTP idempotency is per server process only; a shared store would be needed for several instances.
- IBAN field in `company_settings` (schema change). Until then the admin puts the IBAN in the invoice payment terms.
- Storage bucket for the logo instead of a data URL in `logo_url` (schema change).
- Transactional RPC for editing components, replacing the compensation in code (migration).
- Rate limit on client questions on the public page.
- Bulk moves read the target column's highest position and then write, so two moves into the same column at the same moment can share positions. Fine for one admin; a single SQL statement would fix it.
- Real HTTP 404 status for `/q/[token]` with an invalid token. It now returns 200 with a not-found page because of streaming.
- Public sign-up in Supabase must stay disabled. RLS gives every signed-in user full access, so an open sign-up would hand out admin rights.

## 12. Definition of done (phase 1)

- Create a component with atoms, build a quote from components, edit the document, send it by email.
- Client link shows the PDF plus floating price block, and all three actions work end to end.
- Approval produces a 10% invoice by email.
- Questions and revision requests show up in the admin app.
- Kanban has all 9 columns and moves cards automatically.
- Light and dark mode work. Branding comes from settings.
- Everything runs on test data in the free Supabase account, with no secrets in the repo.
