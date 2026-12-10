# Maple Maven Designs — Operations Platform

One internal web app where Maple Maven tracks every site's projects, tasks, expenses and invoices,
with WhatsApp and email notifications. Launch target: 25 January 2027 (see the kickoff plan).

## Stack

- Next.js 16 (App Router, TypeScript, Tailwind), mobile-friendly
- PostgreSQL on Supabase, via Prisma
- Supabase Auth (login) and Storage (receipts, site photos)
- Twilio WhatsApp API, plus an email provider (to choose: Resend or SendGrid)

## Getting started

1. Create a Supabase project. Copy `.env.example` to `.env` and fill in the values. Both Next.js and Prisma read it.
2. `npm install`
3. `npm run db:migrate` creates the tables.
4. `npm run db:seed` adds the four sites, placeholder expense categories and settings, and the first director (`SEED_ADMIN_EMAIL`).
5. In Supabase > Authentication, create a user with the same email as the director.
6. `npm run dev`, open http://localhost:3000, and sign in.

## Where things live

| Path | What |
| --- | --- |
| `prisma/schema.prisma` | Data model: Site → Project → Phase/Task/Expense/Invoice |
| `src/lib/permissions.ts` | Who can see and do what, per role; the expense approval rules |
| `src/lib/auth.ts` | Current user and `requireUser(roles)` |
| `src/lib/notify.ts` | WhatsApp and email sending, with a log of every message |
| `src/lib/money.ts` | Naira helpers; amounts are stored in kobo |
| `src/proxy.ts` | Session refresh and redirect to /login |

## Placeholders to confirm

These are open questions in the kickoff plan. They are stored as settings or seed data, so changing them needs no new code.

- Director approval limit: ₦500,000 (`director_approval_limit_kobo`)
- VAT rate: 7.5% (`vat_rate_bp`) and invoice prefix `MMD-`
- Expense categories
- Sites beyond Lagos, Abuja, Kaduna and Calabar

WhatsApp stays off (`WHATSAPP_ENABLED=false`) until Meta approves the business sender and message templates. Until then, notifications go by email only.
