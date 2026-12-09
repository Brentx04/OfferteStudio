# Offertestudio

Offertestudio is a quote and invoice tool for a construction and electrical company. Quotes are built from components (a component consists of atoms), sent to the client by e-mail with a private link, and followed up in a kanban pipeline. The client can approve, ask a question, or reject and request an adjusted quote. Approval creates an invoice for 10% of the quote total. It is a mimic project built on Next.js, Supabase, Arc UI and Resend. See [BUILD.md](BUILD.md) for the design, decisions, routes and milestones.

## Requirements

- Node.js 20.9 or newer (Next.js 16 requirement). Node 26 LTS is what this project was developed on and works. There is no `engines` field in `package.json`.
- npm (comes with Node).
- A Supabase project (the free tier is enough).
- Optional: a Resend account for sending real e-mail.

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
   | `RESEND_API_KEY` | Optional. Without it no e-mail is sent and the app shows the client link instead |
   | `EMAIL_FROM` | Optional. Sender, for example `Electro Technics <onboarding@resend.dev>`. Resend only allows your own domain once it is verified |

   `.env.local` is git-ignored.

3. Apply the database schema and test data from `supabase/`. Run the files in `supabase/migrations/` in order (schema, RLS, grants), then `supabase/seed.sql`. You can paste them into the Supabase SQL editor or use the Supabase CLI.

   Optional, for a full demo: `node --env-file=.env.local supabase/seed-demo.mjs` (on Windows PowerShell the same command works). It adds 19 more components, 8 clients, 13 requests spread over every pipeline column, quotes in every status, 3 invoices (created, sent, paid), questions and notifications. It only adds rows, stops if the demo data is already there, and all client addresses use `@example.com`.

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
4. Send the quote. With Resend configured the client gets an e-mail. Without it, the app shows the client link.
5. Open the client link `/q/[token]` in a private window and approve the quote.
6. View the invoice at `/q/[token]/factuur` and in the admin at `/facturen/[id]`. Without Resend the invoice stays unsent until you send it from `/facturen/[id]`.
7. Create a second quote and test the other client actions: ask a question, and reject with a request for an adjusted quote.
8. Check `/inbox` for the question and the request, grouped under their request, and `/pipeline` to see the cards move between columns.
9. Try the list tools: on `/pipeline` tick a few cards and move them with the bar at the bottom; on `/aanvragen` search and filter by status, or change a status on the detail page; on `/componenten`, `/facturen` and `/inbox` use the search field and filters.

The seed adds fictional company settings, components with atoms, clients and a few requests. The new-request form also takes the client details directly.
