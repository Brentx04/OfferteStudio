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
| PDF | To decide: `@react-pdf/renderer` (server-side generation) or HTML-to-PDF. See open questions. |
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
- An atom insert without a component is impossible (NOT NULL FK). The "new component" form creates the component and its atoms in one transaction.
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

Setup order:
1. Develop with Resend's test sender / a test inbox, using the approach from the PXL OpenStage project.
2. After 9 Dec: add the FYI domain and its DNS records (SPF, DKIM, return path) and verify.
3. After the call with Dries: move to the paid FYI environment.

## 7. Documents (quotes and invoices)

- Editable: structured blocks (header, lines, totals, terms) with editable text, not a fixed template.
- House style from `company_settings` and design tokens.
- Same renderer for the browser view, the PDF, and the email attachment, if any.
- Invoice numbering and quote numbering are sequential and unique.

## 8. Design and theming

- Arc UI (uiarc.dev) is the base. Install free items only: `npx shadcn@latest add @uiarc/<name>` (the `@uiarc` registry is set in `components.json`). Read the item's Markdown page (`https://uiarc.dev/components/<name>.md`) before using it and only use documented props.
- **Pro items are not used and not reconstructed.** Arc's licence and its own agent rules forbid rebuilding Pro source, including from screenshots. Where Arc has a Pro item we need (e.g. the kanban board), we build our own implementation with our own code (`@dnd-kit`) and plain Arc tokens. If Arc Pro is wanted later, a licence has to be bought (client work is covered by Pro or Team, handover included).
- Tokens: `src/components/arc/foundation.css`, imported once in the root layout. Use semantic tokens (`--background`, `--surface`, `--foreground`, `--text-secondary`, `--border`, `--accent`, `--success`, `--warning`, `--danger`), never raw colours.
- Light and dark mode via `data-theme` on `<html>`, set before paint from localStorage or the system preference. Toggle in `src/components/theme-toggle.tsx`.
- Accent: Arc's built-in `coral` (light red) via `data-accent="coral"` on `<html>`. Final branding later changes this token, not the components.
- Logo component: `src/components/brand/logo.tsx` (red square, "Electro" over "Technics" in black).
- Copy rules from Arc: sentence case, verbs on buttons, no em dashes, no decorative gradients.
- Installed free items: button, input, textarea, select, combobox, money-input, number-field, dialog, drawer, tabs, switch, toast-stack, badge, card, avatar, empty-state, skeleton, alert, dropdown-menu, tooltip, popover, scroll-area, stepper, segmented-control, sortable-data-table, filter-toolbar, inline-edit, date-picker (+ calendar), user-menu, search-field, breadcrumb, reorderable-list, checkbox, metric-card, timeline, file-dropzone, animated-counter.

## 9. App structure (proposal)

```
/app
  /(admin)
    /pipeline            kanban
    /components          inventory (components + atoms)
    /components/new      create component with atoms
    /quotes/[id]         builder + editor
    /inbox               questions and notifications
    /settings            company settings, branding
  /q/[token]             public client page
  /api                   send quote, approve, question, reject, revision
/lib
  /supabase              clients (server, browser), types
  /email                 Resend client and templates
  /pdf                   document rendering
/supabase
  /migrations            schema, RLS
  seed.sql               test data
```

## 10. Milestones

| # | Milestone | Target |
|---|---|---|
| 0 | Repo, Next.js scaffold, UIARC.dev (free), theming, free Supabase project, env setup. **Done** | Fri 4 Dec |
| 1 | Schema, RLS, grants, seed test data (components + atoms, clients). **Done**, applied to the free project via MCP | Fri 4 Dec |
| 2 | Inventory UI: list, create component with atoms | Mon 7 Dec |
| 3 | Quote builder and document editor, PDF preview | Tue 8 Dec |
| 4 | Client page `/q/[token]` with floating price block | Tue 8 Dec |
| 5 | Three client actions, invoice at 10%, notifications, inbox | Wed 9 Dec |
| 6 | Kanban pipeline with automatic moves | Wed 9 Dec |
| 7 | Resend flow on FYI domain (needs DNS from Dries, 9 Dec) | Thu 10 Dec |
| 8 | Call with Dries: move to paid FYI environment, Resend domain, Supabase config | Next week (Wed, time TBC) |
| 9 | Phase 2: import the real product list, final branding and company details | After Dries delivers |

Dates other than the briefing's are my proposal and can move.

## 11. Open questions for Dries

- PDF approach: generated server-side file, or HTML rendered as a paged view?
- Is the 10% invoice a down payment invoice with its own numbering, and does VAT apply on it?
- Does the admin need login (single admin, or multiple users)?
- Quote validity period and the default VAT rate (21% or 6% for renovation)?
- Real data format for the Niko product list (CSV, API, price list PDF)?
- Exact time of the call next week and what must be ready before it.
- When final branding and company details arrive.

## 12. Definition of done (phase 1)

- Create a component with atoms, build a quote from components, edit the document, send it by email.
- Client link shows the PDF plus floating price block, and all three actions work end to end.
- Approval produces a 10% invoice by email.
- Questions and revision requests show up in the admin app.
- Kanban has all 9 columns and moves cards automatically.
- Light and dark mode work. Branding comes from settings.
- Everything runs on test data in the free Supabase account, with no secrets in the repo.
