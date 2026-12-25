@AGENTS.md

# Maple Maven Designs — Operations Platform

Internal web app for Maple Maven Designs (Nigerian design/construction firm). It tracks every site's projects, tasks,
expenses and invoices in one place, with WhatsApp and email notifications. Built by Ibeh Chimaobi and Madike Olisaemeka.

- Original brief: `Maple_Maven_Operations_Platform_Brief.pdf` (22 Oct 2026). Its November timeline slipped; work started 9 Dec 2026.
- Kickoff plan (living doc, Claude Docs): https://claude.ai/artifact/UHcct9Htd481FMsQheVhif. It holds the revised timeline,
  this week's actions, open questions with deadlines, the technical approach and risks. Keep it in step when plans change.

## Decisions already made (don't re-open unless the user does)

- **Build, not buy:** a custom web app, not a configured SaaS.
- **Stack:** Next.js 16 (App Router, TS, Tailwind) + PostgreSQL on Supabase via **Prisma 6** + Supabase Auth (email/password)
  and Storage + WhatsApp via Meta's Cloud API directly (switched from Twilio on 24 Dec 2026: no middleman fee, the company
  owns it in its own Meta account) + email via Resend. Hosting: Vercel.
- **Prisma, not supabase-js queries + RLS.** The user asked why and accepted it. Consequence: Prisma bypasses RLS, so
  **every query must go through the scopes in `src/lib/permissions.ts`**.
- **Folder:** the local `C:\Users\ibehc\Documents`, deliberately not OneDrive\Documents (sync would choke on node_modules).
- **Money:** stored as kobo in `BigInt` (`amountKobo`, `budgetKobo`); VAT in basis points (`vatRateBp`, 750 = 7.5%). Use `src/lib/money.ts`.
- **One `.env` file** (Next.js and Prisma both read it). `.env.example` is the template; `.env` is gitignored.

## Revised timeline

| Dates | Work |
| --- | --- |
| Dec 9–11 | Kickoff + WhatsApp/Meta setup |
| Dec 10–18 | Design screens |
| Dec 14–23 | Build projects + tasks |
| Dec 24–Jan 1 | Holidays, reduced work |
| Jan 4–13 | Build expenses + invoices |
| Jan 6–15 | Notifications + data import |
| Jan 18–22 | Pilot on one site (if WhatsApp isn't approved by Jan 15, pilot on email only) |
| **Jan 25, 2027** | **Launch, all sites** |

## Scope (from the brief)

Four roles: DIRECTOR (everything), PROJECT_MANAGER (own projects), SITE_STAFF (own tasks and own expenses),
ACCOUNTS (all expenses and invoices). Five features:

1. Projects (site, client, PM, budget, phases, milestones)
2. Tasks (owner, due date, statuses todo/in progress/blocked/done, comments, photos)
3. Expenses (receipt photo, approval: PM or accounts approves; above the director limit a director must also sign off; nobody approves their own)
4. Invoices (line items, VAT, PDF by email, part-paid/paid/overdue, payments)
5. Notifications (the event table is in `src/lib/notify.ts`)

Out of scope: native apps, payroll/HR, inventory, client portal, online payments, accounting integration (CSV export instead), offline mode.

## What exists (as of 10 Dec 2026)

- Database: Supabase project (Ireland, eu-west-1), migrated (`init`) and seeded. `DATABASE_URL` needs `?pgbouncer=true`.
- `prisma/schema.prisma`: full data model. `prisma/seed.ts`: 4 sites, placeholder categories, settings, first director.
- `src/lib/`: `db.ts`, `auth.ts` (`getCurrentUser` memoised per request, `requireUser(roles)`), `permissions.ts`
  (scopes, `can`, `decideExpense`), `money.ts` (incl. `formatNairaShort`), `format.ts` (WAT dates, `lagosToday`,
  status → badge maps), `nav.ts` (sidebar items per role; `ready: false` = shown as "Soon"), `notify.ts`, `supabase/server.ts`.
- `src/proxy.ts`: session refresh + redirect to /login. Public: /login, /auth/*, /api/webhooks. **Next 16 renamed middleware to proxy.**
- UI follows the Open Design prototype (designs folder:
  `C:\Users\ibehc\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\f65b3bc6-934e-48ca-a9a2-ad3ccc1d7f66`).
  Its tokens and component classes (`.btn`, `.badge`, `.card`, `.input`, `.sidebar`, ...) are ported into `src/app/globals.css`;
  tokens are Tailwind utilities (`bg-surface`, `text-muted`, `text-red-fg`). Reuse these rather than raw Tailwind colours.
  Brand (16 Dec 2026, from the company website `C:\Users\ibehc\Documents\maple_maven_designs` and the letterhead in
  Downloads): Poppins for text, Playfair Display for h1–h3 (`next/font` in `app/layout.tsx`), logo gold `#C0A080`
  (`gold`: rules/borders only, too light for text), deeper gold `#7D5F41` (`accent-strong`) for buttons and gold text,
  charcoal `#1F2937`, grey `#4B5563`, teal `#3D7A78` as the "in progress" status colour. Letterhead touches: `.eyebrow`
  (spaced gold capitals), `.tagline` ("Designing Dreams, One Space at a Time", italic serif), `.gold-rule`. Emails,
  the reset template and the invoice PDF use the same palette. **Only these two fonts, everywhere** (the user's rule):
  no monospace or system font stacks (`--font-mono` points at Poppins); emails load both from Google Fonts with only
  generic fallbacks; the PDF embeds Poppins Regular/SemiBold and Playfair Bold/Italic via `@pdf-lib/fontkit`
  (base64 in `src/lib/pdf/fonts.ts`). Neither font has ₦ or Yoruba dotted letters: the invoice PDF draws ₦ itself and strips accents.
- Pages: `/login` (show-password, forgot-password email), `/auth/confirm` (email link → session), `(app)` route group with
  the shell (`(app)/layout.tsx` + `shell-frame.tsx`), `/dashboard` (office roles: stats, needs-attention, projects by site;
  site staff: tasks overdue / due today), `/account/password`.
- `/projects` (office roles only; filters in the URL: `q`, `site`, `status`, `pm`) and `/projects/[id]` with tabs as
  `?tab=phases|tasks|expenses|invoices` (each tab streams in its own Suspense). Out-of-scope ids 404.
- `/projects/new` (director) and `/projects/[id]/edit` (director, or the project's PM): one `ProjectForm`, actions in
  `projects/actions.ts`, validation in `projects/project-input.ts`. A PM can't change code, site, PM or budget (locked in
  the form and ignored on the server). Blank code → `nextCode`: first 3 letters of the site + year + number (Abuja → ABU,
  not the design's ABV; add a `Site.code` column if they want IATA-style codes). "New client…" creates a Client inline.
  Built without a design, following the Log expense form.
- Admin › People (`/admin` → `/admin/users`, director only): list with Active / Invited / Deactivated, add person,
  edit (name, email, WhatsApp number, role), deactivate/reactivate (blocked while they run open projects; you can't
  change your own role or deactivate yourself). No Supabase emails: adding someone calls `generateLink` (creates their
  Supabase login) and shows a one-time link to send on WhatsApp/copy. The link opens `/auth/accept`, which only uses
  the token on a button press (WhatsApp link previews would burn a GET), then `/account/password?welcome=1`.
  Needs `SUPABASE_SERVICE_ROLE_KEY` in `.env` (`src/lib/supabase/admin.ts`, server only); without it the page explains
  how to add it. Phones stored as E.164 via `src/lib/phone.ts`.
- Phases & milestones planner at `/projects/[id]/phases` (director or the project's PM; no design, built from the
  detail tab's look): add/edit/reorder/delete phases (dates optional), add/edit/delete milestones, tick done. Deleting a
  phase cascades its milestones and detaches its tasks. Planners can also tick milestones on the project's Phases tab.
  Loader `phases/data.ts` (`loadPhases`, `phaseStates`), actions `phases/actions.ts`.
- Tasks: `/tasks` (everyone; "My tasks" by default, office roles can switch to everyone's; filters in the URL; open
  tasks grouped Overdue / Due today / Coming up), `/tasks/[id]` (status buttons for the assignee or a planner,
  details, photos, comments; accounts read-only), `/tasks/new?project=` and `/tasks/[id]/edit` (planners; delete
  on the edit page). Rules in `can.workOnTask` / `can.commentOnTask`. Assigning calls `notify("task.assigned")` via
  `after()`. `completedAt` is set when status becomes DONE. Shared filter bar: `src/components/url-filters.tsx`.
- Photos: private Supabase Storage bucket `attachments` (created 10 Dec 2026; images only, 10 MB). Browser shrinks to
  ≤2000px JPEG, gets a one-time signed upload URL from a server action, uploads straight to Storage (Vercel caps
  request bodies at 4.5 MB), then a second action checks the object exists and records the Attachment. Shown via
  1-hour signed URLs. Helpers in `src/lib/storage.ts`; reuse for expense receipts.
- Expenses: `/expenses` (everyone, inside `expenseScope`; filters in the URL; "Awaiting my approval" toggle via
  `awaitingDecisionBy`; totals; CSV download for director/accounts at `/expenses/export`, formula-injection safe),
  `/expenses/new?project=` (receipt photo required, uploaded to `receipts/<userId>/` before the expense exists, checked
  on submit), `/expenses/[id]` (details, receipt, approval timeline, Approve / Reject-with-note panel when
  `decideExpense` allows, Withdraw for the submitter while untouched). The director limit comes from the
  `director_approval_limit_kobo` setting (`src/lib/settings.ts`); above it a PM/accounts approval moves the expense to
  AWAITING_DIRECTOR and notifies directors. Decisions use a status-guarded `updateMany` so two approvers can't both win.
  Approval rules and queues checked in a rolled-back transaction. Image shrink/upload shared in `src/lib/image-upload.ts`.
- Invoices: `/invoices` (director, accounts, PMs read-only for their projects; filters in the URL incl. "Unpaid";
  Outstanding/Overdue totals; CSV at `/invoices/export`), `/invoices/new?project=` and `/invoices/[id]/edit` (drafts
  only; line items with live totals; "New client…" inline), `/invoices/[id]` (lines, totals, Bill to with editable client
  details, payments with record/remove, Issue / Email again / Void), `/invoices/[id]/pdf` (opens in the browser).
  Lifecycle in `src/lib/invoices.ts`: drafts carry a throwaway `DRAFT-<uuid>` number; issuing assigns the next number
  (gapless: issued invoices are voided, never deleted; void only with no payments) and emails the PDF to the client.
  Numbering (23 Dec 2026, from Emeka's invoice #160): `invoice_numbering` = running (default: prefix + one more than the
  highest issued, never below `invoice_next_number`, which should be 161) or yearly (`<prefix><year>-0001`).
  Layout follows his invoice: columns Item / Price / Quantity / Amount, heading rows (`InvoiceLine.isHeading`, qty 0,
  price 0, so every total ignores them), "Amount due" in large print, terms (`invoice_terms`) and a signature block
  signed by `invoice_company_name` (default Maple Maven Limited) with the image at `invoice_signature_path` (Storage,
  `settings/`; never on drafts or void). The PDF draws ₦ from Poppins' N plus two strokes. All of it is editable in
  Admin › Invoices (`/admin/invoices`, director), which also opens a sample PDF. Still waiting on Emeka: his 0.5% tax
  skips some lines (board, profile), which per-invoice VAT can't express yet; which logo/tagline is current; whether
  the client signs too. Status from payments (SENT/PART_PAID/PAID); OVERDUE is computed on read
  (`effectiveStatus`, `statusWhere`), never stored. PDF via `pdf-lib` (`src/lib/pdf/invoice-pdf.ts`, logo embedded in
  `logo.ts`; ₦ drawn by hand, see above). Optional settings `invoice_company_details` and
  `invoice_payment_details` print the address/TIN and bank details. `notify()` now takes email attachments (not logged)
  and returns per-channel results; without `EMAIL_API_KEY` an email is only logged and the page says nothing was sent.
  Overdue invoices show in the dashboard's "Needs your attention" for directors and accounts. Shared CSV helpers in `src/lib/csv.ts`.
  Numbering, figures, filters, validation and PDF checked in a rolled-back transaction.
- Notifications: events in `src/lib/notify-events.ts`; all wording (email text + WhatsApp template bodies to submit to
  Meta, with sample values) in `src/lib/messages.ts`. `notify()` sends WhatsApp only with WHATSAPP_ENABLED=true AND the
  event's approved template name (`WHATSAPP_TEMPLATE_*` env vars; suggested names in `messages.ts`), never free text
  (except `system.test`, which only reaches a number that wrote to the business in the last 24 h). Events marked
  `fallback: "EMAIL"` (due tomorrow, overdue, expense decided) go by email when WhatsApp didn't, so an email-only pilot
  works. A `ref` on a message makes it send once per address (dedupe via the Notification payload). Email in
  `src/lib/email.ts`: Resend or SendGrid over HTTP (`EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`). Every email is sent as
  plain text plus branded HTML built from that text by `src/lib/email-html.ts` (a link alone on a line becomes a button, "• " lines a
  list, ALL-CAPS lines headings; logo inline via CID from `email-logo.ts`), so wording stays plain text. Without a key it's
  log-only. Tested end to end on 24–25 Dec 2026 from a throwaway Meta portfolio ("Chimaobi Dev Test", test number +1 555 654 1819):
  free text and the approved `task_assigned` / `task_due_tomorrow` templates arrived. WhatsApp sends via Graph API `/{WHATSAPP_PHONE_NUMBER_ID}/messages` (`WHATSAPP_ACCESS_TOKEN`, a system-user
  token). Delivery receipts: `/api/webhooks/whatsapp` (GET = Meta's verify-token handshake, POST checked with
  `X-Hub-Signature-256` against `WHATSAPP_APP_SECRET`); the webhook URL is set once in the Meta app dashboard.
  Scheduled jobs (`vercel.json`, 06:00 UTC = 07:00 Lagos; `/api/cron/*`, Bearer `CRON_SECRET`): daily = one digest per
  person of tasks due tomorrow and tasks that became overdue yesterday (assignee + the project's PM), invoices 1/7/14/30
  days late to accounts (directors if no accounts), and to clients only if setting `invoice_client_reminders` = "on";
  Mondays = weekly summary email (directors: all live projects by site + invoices; PMs: theirs). Admin › Notifications
  (`/admin/notifications`, director): setup checklist, template texts, send-yourself-a-test, run jobs now, message log.
  Email adapters, fallback, dedupe, both jobs and the webhook checked against the DB (test rows deleted after).
- `getCurrentUser` awaits `connection()`: link prefetches expose cookies early and Supabase reads the clock, which
  Cache Components forbids before request-time work. `/` redirects to /dashboard in `next.config.ts`. Shared helpers: `src/lib/projects.ts`
  (`approvedSpendByProject`, `budgetFigures`), `invoiceTotals`/`lineKobo` in `money.ts`, `formatMonthRange` in `format.ts`.
- Designs still missing from the folder (create/edit project, phases and People were built without one): task list/detail, create/edit task, and
  expense detail, and every round-2 screen except expense list and log expense (index links to them but the files were never saved).
- Verified: typecheck, lint and `next build` pass; login page checked at 1280px and 360px. Project queries checked on sample
  data in a rolled-back transaction. Dashboard and project screens not yet seen in a browser with data (needs a login).
- Git: everything up to deploy prep is committed on `main` and pushed to https://github.com/BeamX-Solutions/maple-maven-hub
  (`origin`). Work goes straight to `main`; no pull requests, no feature branches. Commit only when the user asks.
  No Claude/Anthropic co-author trailers in commit messages.

## Next steps

1. Supabase: custom SMTP via Resend and the branded reset template (`supabase/templates/`, links to /auth/accept) are set up
   in the dashboard by hand. Authentication → URL Configuration must have Site URL = the Vercel URL and allow `http://localhost:3000/auth/confirm` and `https://maple-maven-hub.vercel.app/auth/confirm`,
   or reset links fail.
2. All five features are built. To switch notifications on: verify the sending domain in Resend (chosen 15 Dec 2026), set
   `EMAIL_PROVIDER`/`EMAIL_API_KEY`/`EMAIL_FROM`; submit the five WhatsApp templates (Admin › Notifications shows them)
   (in Meta's WhatsApp Manager) and fill `WHATSAPP_TEMPLATE_*` with their names once approved; set `CRON_SECRET` and the rest of `.env` in Vercel.
3. Deployed to Vercel on 11 Dec 2026: https://maple-maven-hub.vercel.app (region dub1, deploys from `main`).
   Env vars in Vercel are everything in `.env` except `SEED_ADMIN_*`, with `APP_URL` set to the Vercel URL.
   Live DB cleared on 23 Dec 2026 after the client demo (`testdata:remove -- --users`): only the developer's director
   login, the four sites, categories and settings remain. Client testing started 24 Dec 2026: Emeka
   (emeka.dioha@maplemavendesigns.com, DIRECTOR) and Kendra (kendra@maplemavendesigns.com, PROJECT_MANAGER), added via
   Admin › People; they sign in with Forgot password (Supabase sends via Resend SMTP, branded template). Everything they
   enter is test data, to be cleared before the pilot. Fix reported bugs first (from 4 Jan), then the follow-ups. Demo minutes' follow-ups: hide budgets from PMs, tasks → milestone-based PM focus, project
   brief + files, client workspace, logistics spend report, Emeka's invoice template, two-tier expenses (transfer → breakdown).
   Post-pilot idea (24 Dec 2026, from the developer): log expenses by WhatsApp chat. Staff send a receipt photo to the
   business number; a guided chat asks project (from their scope), amount and description, then the expense enters
   the normal approval flow; STATUS lists theirs; PMs approve with buttons. Sender matched by `User.phone`. Inbound
   messages already reach `/api/webhooks/whatsapp` (ignored today). Needs WhatsApp live first; replies inside the
   24-hour window are free. Estimate 4–5 days. Not yet raised with Emeka.
   The demo data can be re-added with `testdata:accounts` + `testdata:seed` + `testdata:demo`. Client review guide (Claude Docs):
   https://claude.ai/artifact/QABorACnjWdLHrueJAW3Eh.
   Scripts in `scripts/test-data/`: `npm run testdata:accounts | testdata:seed | testdata:demo | testdata:check | testdata:remove [-- --users]`
   (`remove` deletes TEST-001, every `DEMO-` project and their `example.com` clients).
   `testdata:check` signs in as each role and opens every page (live site by default, or pass a URL): access, scope,
   crashes and what each role sees; 184 checks, all passing on 12 Dec. Passwords in `scripts/test-data/.accounts.tsv`
   (gitignored). `remove` doesn't delete Storage files (receipts/photos); clear orphans in the `attachments` bucket by hand.
   From the developer's machine the DB can take ~15 s to connect, past Prisma's 5 s default: append
   `&connect_timeout=60&pool_timeout=120&connection_limit=1` to `DATABASE_URL` in the shell for scripts (the site is unaffected).
4. Next: data import (where existing records live is still an open question), pilot prep.

## Open questions (placeholders in code until answered)

- Sites beyond the four, and the PM for each
- User count per role
- Director approval limit (placeholder ₦500,000)
- Expense categories (placeholder list)
- Invoice template (company address/TIN and bank details go in the `invoice_company_details` / `invoice_payment_details`
  settings), VAT rate (placeholder 7.5%), numbering (placeholder `MMD-2026-0001`), default payment terms (placeholder 30 days)
- WhatsApp business number and Meta Business account owner. Verification should start ASAP: it gates notifications.
- Where existing records live, and how much history to import
- Email: decided 15 Dec 2026 — Resend, from notifications@maplemavendesigns.com, EMAIL_REPLY_TO is temporarily a developer's own address for testing; set it back to accounts@maplemavendesigns.com before the pilot
- Whether clients get automatic overdue reminders (`invoice_client_reminders`, off by default)
- Which site pilots
- Budget and launch sign-off

## Gotchas

- Next.js 16: read `node_modules/next/dist/docs/` before using an API (see AGENTS.md). Pages reading cookies or the DB need
  a Suspense boundary (`loading.tsx`) or the build fails with "uncached or runtime data during prerendering".
- `tsconfig` target is ES2022 (BigInt literals need ≥ ES2020).
- `WHATSAPP_ENABLED=false` until Meta approves the sender and templates. Business-initiated WhatsApp messages must use approved templates (by name + language).
- npm warns that it skipped install scripts. `postinstall` runs `prisma generate`; run `npx prisma generate` manually if the client seems stale.
