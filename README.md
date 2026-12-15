# Booking & Scheduling Platform on Supabase

Showcase project (not client work). Bookings for clinics, salons and agencies: customers find a free time, book and
pay; staff see a live week calendar; reminders go out by email and push. Built on Supabase (Postgres, Auth, Realtime,
Edge Functions, Storage) with React, Stripe and Firebase Cloud Messaging.

![Staff calendar](docs/staff-calendar.png)

## Results

| What | Number |
|---|---|
| Double booking | impossible in the database: 100 simultaneous requests for one slot through the REST API, **1 booked, 99 rejected** (`23P01`), 1 row; all 100 answered in about 200 ms |
| Database tests (pgTAP) | 25: booking rules (server-set price and length, hours, past, back to back, holds, slots) and row level security (tenants, customers, anonymous) |
| Edge Function tests | 6: checkout (RLS ownership, one session per booking), webhook (signature, duplicate event, late payment refund), reminders sent once |
| Browser tests (Playwright) | 3: book and cancel, paid hold starts checkout, staff calendar updates live when a customer books |
| Scheduled jobs | `pg_cron`: expire unpaid holds every minute, reminders every 5 minutes through `pg_net` (returned HTTP 200 in CI) |

![Booking page](docs/booking-page.png)

The booked 09:00 to 09:45 physio session removes the 09:00, 09:15 and 09:30 starts; the last start is 16:15 so the
45-minute session ends at 17:00.

## Screenshots
Local Supabase with the seed data; one free booking made as a customer, seen by staff.

| | |
|---|---|
| ![Catalogue](docs/screenshots/01-catalogue.png) **Catalogue:** two businesses, each in its own time zone | ![Times](docs/screenshots/02-free-times.png) **Free times** from `available_slots` for a service and staff member |
| ![Booked](docs/screenshots/03-booked.png) **Booked:** the slot leaves the list | ![Mine](docs/screenshots/04-my-bookings.png) **My bookings:** confirmed, with cancel |
| ![Staff](docs/screenshots/05-staff-calendar-live.png) **Staff calendar** updates live over Realtime | ![RLS](docs/screenshots/06-rls-policies.png) **Row level security** policies in Supabase Studio |

Paid services start a Stripe Checkout hold; that page needs the owner's Stripe test keys.

## How double booking is prevented ([ADR 2](docs/adr/0002-no-double-booking-in-the-database.md))

```sql
period tstzrange not null,
constraint bookings_no_overlap exclude using gist (staff_id with =, period with &&)
  where (status in ('pending_payment', 'confirmed'))
```

- A trigger sets `period` from the service duration and copies price and currency from the service; the client can
  send any price or status, the database ignores it. Past times, times outside working hours (business time zone)
  and staff who do not offer the service are rejected.
- Unpaid holds last 15 minutes, then `pg_cron` frees the slot.
- The app reads error `23P01` as "someone just took that time" and reloads the slots.
- The trigger takes a per-staff advisory lock first. Without it, overlapping concurrent inserts waited on each other's
  uncommitted rows and deadlocked: at 300 racers, 8 of 8 runs had `40P01` errors and p95 above 10 s. With it,
  8 of 8 runs: 1 booked, 299 rejected with `23P01`, p95 under 470 ms. CI runs both 100 and 300 racers.

## Security ([ADR 3](docs/adr/0003-rls-model.md))

- RLS on all 11 tables. The catalogue is public; a booking is visible to its customer and to that business's staff.
- Customers cancel through `cancel_booking()` (24-hour rule); staff can always cancel; only owners change prices.
- Payments are written only by the Stripe webhook; Realtime streams obey the same policies.

## Payments and reminders ([ADR 4](docs/adr/0004-payments.md), [ADR 5](docs/adr/0005-reminders.md))

![Sequence](docs/diagrams/05-sequence.png)

- Stripe Checkout per booking with an idempotency key; the webhook verifies the signature, stores each event id once,
  and refunds a payment that arrives after the hold expired.
- Reminders 24 h and 1 h before; each `(booking, kind, channel)` is claimed before sending, so it goes out once.
  Email over HTTP; push through FCM HTTP v1 when a Firebase service account is set.

## Run it

```
npm ci && npm run db:start                     # local Supabase (Docker)
docker run -d --name stripe-mock --network supabase_network_supabase-booking -p 12111:12111 stripe/stripe-mock:v0.207.0
cp supabase/functions/.env.example supabase/functions/.env && npx supabase stop && npm run db:start
npm run db:reset && npm run test:db            # migrations, seed, pgTAP
scripts/setup-cron-secrets.sh
eval "$(npx supabase status -o env)" && export API_URL ANON_KEY SERVICE_ROLE_KEY MAILPIT_URL
npm run test:race && npm run test:functions
cd web && cp .env.example .env.local && npm ci && npm run dev    # http://localhost:5173
```

Seed users (password `Test-local-only1`): `cora@example.test` (customer), `sam@clinic.example.test` (staff),
`owner@clinic.example.test`, `owner@salon.example.test`.

Real services need the user's accounts: Stripe test keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, no
`STRIPE_API_HOST`), a Firebase service account (`FCM_SERVICE_ACCOUNT`), a hosted Supabase project for deployment.

## Cost

Local and CI: free. Hosted: Supabase Free tier covers a pilot; Pro is $25/month per project. Stripe takes its
per-transaction fee; FCM is free.

## Design docs

- ADRs: [docs/adr](docs/adr): Supabase local first, no double booking in the database, RLS model, payments, reminders.
- Diagrams: [docs/diagrams/architecture.drawio](docs/diagrams/architecture.drawio), 9 pages: context, containers,
  deployment, data flow, sequence with edge cases, use cases, modules, ERD, state machine.

## Stack

Supabase CLI 3.6 (Postgres 17, GoTrue, PostgREST, Realtime, Edge runtime/Deno 2, Storage), pg_cron, pg_net, Vault,
btree_gist, pgTAP; React 19, Vite 8, TypeScript 7, Tailwind 4, shadcn/ui; Stripe SDK 23 + stripe-mock;
FCM HTTP v1; Playwright 1.66; GitHub Actions.
