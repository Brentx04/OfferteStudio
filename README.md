# Offertestudio

Offertestudio is a quote and invoice tool for a construction and electrical company. Quotes are built from components (a component consists of atoms), sent to the client by e-mail with a private link, and followed up in a kanban pipeline. The client can approve, ask a question, or reject and request an adjusted quote. Approval creates an invoice for 10% of the quote total. Since the uitbreiding of 9 December it also covers meetstaat import, a calculation model with margins, supplier articles, projects, progress statements and invoices from approved statements. It is a **prototype on test data only** (it validates the structure; it is not the base of the real project). It is a mimic project built on Next.js, Supabase, Arc UI and Resend. See [BUILD.md](BUILD.md) for the design, decisions, routes and milestones.

## Requirements

- Node.js 20.9 or newer (Next.js 16 requirement). Node 26 LTS is what this project was developed on and works. There is no `engines` field in `package.json`.
- npm (comes with Node).
- A Supabase project (the free tier is enough).
- Optional, for sending real e-mail: a Gmail account with an app password (SMTP), or a Resend account.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

   Use `npm ci` for a clean install from `package-lock.json`.

2. Create `.env.local` by copying `.env.example` and filling in the values:

   | Variable | Notes |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL from Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon (publishable) key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Server only. Never prefix it with `NEXT_PUBLIC_` and never commit it |
   | `NEXT_PUBLIC_APP_URL` | Base URL used in client links, for example `http://localhost:3000` |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Optional. SMTP wins over Resend when `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS` are set. Gmail: `smtp.gmail.com`, port `465`, your address and a 16-character app password (not your normal password). The sender is the company name plus `SMTP_USER`; `SMTP_FROM` overrides it |
   | `RESEND_API_KEY` | Optional, used when SMTP is not set. Without SMTP and Resend no e-mail is sent and the app shows the client link instead |
   | `EMAIL_FROM` | Optional, Resend only. Sender, for example `Electro Technics <onboarding@resend.dev>`. Resend only allows your own domain once it is verified |
   | `ADMIN_NOTIFY_EMAIL` | Optional. Admin notification mails (client questions, quote decisions) go only to this address. Empty means in-app notifications only. The company e-mail is never used |
   | `CEBEO_CUSTOMER_NUMBER`, `CEBEO_USERNAME`, `CEBEO_PASSWORD` | Optional, server only. Credentials of the Cebeo price webservice. Without all three the Cebeo price refresh stays inactive and nothing is sent to Cebeo |
   | `CEBEO_ENDPOINT` | Optional. Overrides the default Cebeo endpoint |

   `.env.local` is git-ignored.

3. Apply the database schema and test data from `supabase/`. Run the files in `supabase/migrations/` in order (schema, RLS, grants), then `supabase/seed.sql`. You can paste them into the Supabase SQL editor or use the Supabase CLI.

   The migrations, in order:

   1. `20261204120000_init_schema.sql`
   2. `20261204120100_rls.sql`
   3. `20261204120200_api_grants.sql`
   4. `20261209120000_request_work_types.sql` (type of work on a request)
   5. `20261210090000_calculatie_model.sql` (calculation model, projects, statements, invoice lines). It also creates the private storage bucket `dossiers` (50 MB per file), so you do not have to create it by hand.
   6. `20261210150000_review_fixes.sql` (one project per request, supplier article price kept on atoms)
   7. `20261211090000_notification_body.sql` (the client's remark stored with a notification, shown in the inbox)

   Optional, for a full demo: `node --env-file=.env.local supabase/seed-demo.mjs` (on Windows PowerShell the same command works). It adds 19 more components, 8 clients, 13 requests spread over every pipeline column, quotes in every status, 3 invoices (created, sent, paid), questions and notifications. It only adds rows, stops if the demo data is already there, and all client addresses use `@example.com`.

   Further optional seeds, run in this order (after `seed.sql`; the last two need the migrations above):

   ```bash
   node --env-file=.env.local supabase/seed-demo.mjs            # demo clients, requests, quotes, invoices
   node --env-file=.env.local supabase/seed-demo-services.mjs   # extra components and the type of work for the demo requests
   node --env-file=.env.local supabase/seed-calculatie.mjs      # demo catalogue: DEMO- supplier articles, components with atoms and labour, nested packages
   ```

   All prices in these seeds are invented. `seed-demo-services.mjs` expects `seed-demo.mjs` to have run first.

4. Create one admin user in Supabase (Authentication, Users, Add user). Use an e-mail and password, and confirm the e-mail. There is no sign-up page and no seeded account, so this user is the only way to log in.

### Required: disable public sign-up

In the Supabase dashboard go to Authentication, Sign In / Providers, and turn **Allow new users to sign up** off.

The row level security policies give every signed-in user full access to all data. If sign-up stays open, anyone can create an account and become an admin.

## Commands

```bash
npm run dev     # development server on http://localhost:3000
npm run build   # production build
npm run lint    # ESLint
```

`npm run start` serves the production build.

Check the meetstaat parser against the two demo spreadsheets (it compares the result with the expected CSVs in `Buildplan/Demo_ElectroTechnics_testdata/demo-electro-technics`):

```bash
node scripts/check-meetstaat.mjs
```

`node scripts/check-pricing.mjs` checks 21 pricing rules in the same way.

The meetstaat script should report that all 71 lines (layout A) and all 86 lines (layout B) match.

Both scripts import TypeScript files directly, so it needs a Node version that runs `.ts` files natively (it was run on Node 26).

### Windows PowerShell

If PowerShell blocks npm with "npm.ps1 cannot be loaded because running scripts is disabled", either call the `.cmd` version:

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd run lint
```

or allow local scripts once for your user:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

## Test flow

1. Start the app and log in with the admin user. Open `/instellingen` and check the company details, accent colour and logo.
2. Create a request (`/aanvragen`), then make a quote from it.
3. In the quote builder (`/offertes/[id]`), add components from the inventory. Create or edit components on `/componenten` if needed. Edit the document texts and check the preview at `/offertes/[id]/voorbeeld`.
4. Send the quote. With SMTP or Resend configured the client gets an e-mail. Without it, the app shows the client link.
5. Open the client link `/q/[token]` in a private window and approve the quote.
6. View the invoice at `/q/[token]/factuur` and in the admin at `/facturen/[id]`. Without e-mail configured the invoice stays unsent until you send it from `/facturen/[id]`.
7. Create a second quote and test the other client actions: ask a question, and reject with a request for an adjusted quote.
8. Check `/inbox` for the question and the request, grouped under their request, and `/pipeline` to see the cards move between columns.
9. Try the list tools: on `/pipeline` tick a few cards and move them with the bar at the bottom; on `/aanvragen` search and filter by status, or change a status on the detail page; on `/componenten`, `/facturen` and `/inbox` use the search field and filters.

The seed adds fictional company settings, components with atoms, clients and a few requests. The new-request form also takes the client details directly.

### Test flow for the calculation, project and invoice chain

Run the migrations and `seed-calculatie.mjs` first, so there are components and supplier articles to price with.

1. Open a request on `/aanvragen/[id]` and upload a demo meetstaat in the dossier (kind meetstaat), for example `Buildplan/Demo_ElectroTechnics_testdata/demo-electro-technics/DEMO_MS_Elektriciteit_Residentie_Wilgenhof_layoutA.xlsx`. Only `.xlsx` can be imported.
2. Click "Meetstaat importeren". Check the suggested column mapping, adjust it if needed and import. A new quote version opens at `/offertes/[id]`.
3. Fill the lines: assign a component, a supplier article or a free price, or mark a line as external (supplier, request status, received amount). Use the "Leeg" filter and the counter until no line is left empty. Pro memorie lines stay empty on purpose.
4. Check the margins per category in the margins form. Open `/leveranciers`, change the price of an article, and see that the draft quote is recalculated.
5. Send the quote. The total is rounded to a whole euro at that moment. Without e-mail configured the app shows the client link.
6. Open `/q/[token]` in a private window and approve. The 10% invoice is created and the quote is put in a project (`/projecten`).
7. In the project, create a progress statement for a month, fill in the current quantities, save and submit. Copy the link of the statement.
8. Open the link `/v/[token]` in a private window and approve. Alternatively, upload a signed statement on the statement page.
9. Create the invoice from the approved statement. At `/facturen/[id]` press send: the client gets a mail with a link to `/v/[token]/factuur`, where the printable statement (`/v/[token]/afdruk`) is linked as the PDF attachment. Without e-mail configured, print both through the browser print dialog and mark the invoice as sent.
10. Back on the sent quote, use "Nieuwe versie maken" to test versions: after the new version is sent, the old client link shows a notice and no actions.

To test the Cebeo price refresh you need real Cebeo credentials in `.env.local`. Without them the button answers that the key is missing.
