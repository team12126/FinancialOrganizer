# CrabBots Purchasing Tracker

Internal web app for the CrabBots robotics team. It replaces the Google Sheets budget and BOM, and tracks every robot part, purchase request, order and payment.

**Stack:** Next.js 16 (App Router, TypeScript), Tailwind CSS 4, Supabase (Postgres, Auth, Row Level Security), Lucide icons. It deploys to Vercel.

## Run it locally (Windows Command Prompt)

You need [Node.js 20+](https://nodejs.org) and a free [Supabase](https://supabase.com) project.

1. **Create the database.** In Supabase, open **SQL Editor** and paste in all of `supabase\migrations\0001_init.sql` and run it. Then run `0002_grants.sql` and `0003_sections.sql` the same way, each in a new snippet.
2. **Configure auth.** Go to **Authentication → URL Configuration**. Set *Site URL* to `http://localhost:3000` and add `http://localhost:3000/auth/callback` to *Redirect URLs*. To skip email confirmation for team accounts, turn off **Authentication → Providers → Email → Confirm email**.
3. **Add your keys.**
   ```cmd
   copy .env.example .env.local
   notepad .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from **Project Settings → API**. Never use the service-role key.
4. **Install and start.**
   ```cmd
   npm install
   npm run dev
   ```
   Open http://localhost:3000.
5. **Create the first account.** The first person to sign up becomes the **mentor**; everyone after that starts as a **student**. The mentor assigns captain and mentor roles in **Settings**.

## Import the existing spreadsheet

In Google Sheets, use **File → Download → Comma-separated values** on the BOM tab. Then, in the app, open **Settings → Import BOM from CSV**:

1. Pick the file. Title rows above the header are detected; change the header row if the guess is wrong.
2. Check the column mapping. Common names are matched automatically: *Item*, *Qty*, *Price Each*, *Supplier* and so on.
3. Review the preview: errors in red, warnings in amber, parts already in the BOM flagged. Compare *Imported BOM total* with the sheet's *Total* column.
4. Confirm. Rows with errors are listed and are not imported. Existing parts are never overwritten.

The importer handles currency symbols, thousands separators, blank cells, commas and quotes inside fields, unknown statuses (set to *Need*, with the original value kept in Notes) and duplicate names.

**"Record payments" option:** the app counts money as spent only when a payment is recorded. If the spreadsheet treated *Ordered* and *Arrived* parts as already spent, tick this option so the imported totals match.

## How the money is calculated

Every calculation is in `src/lib/finance.ts`. Sums are done in whole cents.

| Figure | Definition |
|---|---|
| Part total | quantity × unit price |
| Total BOM cost | sum of all part totals (KOP parts included) |
| Order total | Need + Approved + Ordered part totals |
| Money spent | sum of recorded payments, including general expenses not linked to a part |
| Committed | unpaid balance of Approved + Ordered parts, i.e. max(0, total − paid) for each part |
| Available budget | base + additional + other funding, plus student dues when "incl. dues" is selected |
| Money remaining | available − spent − committed |

| Status | Effect |
|---|---|
| Need | In BOM and Order totals. Not committed. |
| Approved | Committed until paid. |
| Ordered | Committed until paid. Payments move the paid amount to *spent*. |
| Arrived | Counted only through recorded payments. Unpaid arrived parts are flagged on the Dashboard and Budget pages. |
| Covered by KOP | In BOM total only. Never reduces the budget. |

A partial payment of $40 on a $100 Approved part gives $40 spent and $60 committed. The same money is never counted twice.

## Roles and permissions

Permissions are enforced in Postgres (Row Level Security plus the `review_request` function), not only by hiding buttons.

| | Student | Captain | Mentor |
|---|---|---|---|
| View BOM, submit requests, see own requests | ✓ | ✓ | ✓ |
| Approve or reject requests (adds the part to the BOM) | | ✓ | ✓ |
| Add and edit parts, manage carts, record payments, import CSV | | ✓ | ✓ |
| View budget and payments | | ✓ | ✓ |
| Change budget, delete parts, change roles | | | ✓ |

## Tests

```cmd
npm test
```

32 tests cover the financial rules (price/quantity edits, KOP, partial payments, the dues toggle), CSV import and export round-trips, vendor carts, and the database. The database tests run the real migration in an in-process Postgres (PGlite) and check that students can't edit parts, the budget, payments or roles, can't approve their own requests, and only see their own requests. They also check that approving a request adds the part to the BOM and writes the approval history.

## Deploy to Vercel

1. Push this repo to GitHub and import it in Vercel. The framework (Next.js) is detected automatically.
2. Add the two `NEXT_PUBLIC_SUPABASE_*` environment variables.
3. In Supabase auth settings, set *Site URL* to your Vercel URL and add `https://<your-app>.vercel.app/auth/callback` to *Redirect URLs*.

## Project layout

```
supabase/migrations/0001_init.sql   schema, RLS policies, approval workflow
src/lib/finance.ts                  all financial calculations and vendor carts
src/lib/importer.ts, csv.ts         CSV parsing, column mapping, validation, export
src/components/DataProvider.tsx     data loading and every database write
src/app/(app)/*                     Dashboard, BOM, Vendor Carts, Requests, Budget, Settings
src/proxy.ts                        session refresh and sign-in redirect
tests/                              finance, importer and database tests
```
