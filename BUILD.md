# BUILD.md: Offertestudio

Mimic of a real construction client project. Quotes are built from components, sent to the client by email, and followed up in a kanban pipeline.
Source: `Buildplan/Briefing_Offertestudio_Brent_04122026.pdf` (4 Dec 2026).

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
| Email | Resend |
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
5. Send: Resend email with a button to the browser link (`/q/[token]`).

### Client side: `/q/[token]`
- **Left:** PDF view with vertically scrolling pages.
- **Right:** floating block with company name, price excl. VAT, VAT percentage, price incl. VAT.
- Three actions:
  1. **Approve:** server creates an invoice for 10% of the total and emails it (via Resend, for now). The pipeline moves to *Goedgekeurd*.
  2. **I have a question:** modal with text field and send button. Lands in the admin inbox in the app (`messages` + notification).
  3. **Reject:** optional reason. Then either *confirm* (moves to *Afgekeurd*) or *request an adjusted quote*. The request sends the client a confirmation email, creates an admin notification ("contact the client"), and moves the card to *Te contacteren*.
- Page must be idempotent: approving twice does not create two invoices.

## 6. Email (Resend)

Templates, in the house style:
- Quote sent (button to browser link)
- Invoice (10%) after approval
- Confirmation to client after an adjusted-quote request
- Optional: admin notification mail for questions and requests

Implementation (`src/lib/email.ts`, `src/lib/invoice-email.ts`):
- Every send goes through `sendEmail()`. Without `RESEND_API_KEY` nothing is sent (a warning is logged) and the app shows the client link so the admin can share it by hand.
- Sender: `EMAIL_FROM`, with the display name taken from `company_settings.name`.
- Idempotency keys passed to Resend: `quote-sent/{quoteId}`, `invoice/{invoiceId}`, `invoice-resend/{invoiceId}/{timestamp}` (the admin can deliberately resend an invoice, so that key is unique per attempt) and `revision-confirmation/{quoteId}`.
- There is no admin notification mail yet. Admin notifications are in-app only (`/inbox`).

Setup order:
1. Develop with Resend's test sender / a test inbox, using the approach from the PXL OpenStage project.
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
    /aanvragen/[id]                request detail, status select, make a quote
    /componenten                   inventory: search, category filter, create, edit, delete
    /offertes/[id]                 quote builder with live document editor
    /offertes/[id]/voorbeeld       A4 preview, print to PDF
    /facturen                      invoices: totals, search, status filter, sort
    /facturen/[id]                 invoice detail, edit texts and due date, send, mark paid
    /facturen/[id]/voorbeeld       A4 invoice preview, print to PDF
    /inbox                         grouped per request: questions, revisions, notifications
    /instellingen                  company settings, branding, logo, live header preview
  /q/[token]                       public client quote page
  /q/[token]/factuur               public client invoice page
  /login                           admin login
src/lib
  /supabase                        clients (server, browser, admin)
  company.ts, document.ts, money.ts, pipeline.ts, quote-data.ts, invoice-data.ts
  search.ts, inbox.ts              client-side search, inbox grouping
  email.ts, invoice-email.ts       Resend wrapper and e-mail templates
src/components
  /arc                             installed Arc UI items
  /document/quote-document.tsx     shared quote and invoice renderer
  /brand, /ui                      logo and shared UI parts (list-toolbar, bulk-move-bar, button-link)
supabase
  /migrations                      schema, RLS, grants
  seed.sql                         test data
  seed-demo.mjs                    optional demo data for every screen
```

There are no `/api` route handlers. Everything the proposal listed under `/api` (send quote, approve, question, reject, revision) is a server action (`send-actions.ts` and `actions.ts` next to the pages). The public page uses the service-role client inside those actions after validating the token; the browser never touches the tables. (`src/proxy.ts` still lists `/api/q/` as public, a leftover that matches nothing.)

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

Dates other than the briefing's are my proposal and can move.

## 11. Open questions for Dries

- ~~PDF approach: generated server-side file, or HTML rendered as a paged view?~~ Decided: paged A4 HTML view, PDF through browser print.
- Is the 10% invoice a down payment invoice with its own numbering, and does VAT apply on it?
- ~~Does the admin need login (single admin, or multiple users)?~~ Decided for phase 1: single admin with Supabase Auth. Revisit if multiple users are needed.
- Quote validity period and the default VAT rate (21% or 6% for renovation)?
- Real data format for the Niko product list (CSV, API, price list PDF)?
- Exact time of the call next week and what must be ready before it.
- When final branding and company details arrive.

## Open points for phase 2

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
