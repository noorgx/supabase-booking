# Booking & Scheduling Platform on Supabase: bookings, payments and reminders for clinics, salons and agencies

Showcase project (not client work). Customers find a free time, book and pay; staff see a live week calendar; reminders go out by email and push.

- **Stack:** Supabase (Postgres, Auth, Realtime, Edge Functions, Storage) with React, Stripe and Firebase Cloud Messaging.
- **No double booking:** enforced in the database; 100 simultaneous requests for one slot, 1 booked, 99 rejected.
- **Tests:** 25 pgTAP, 6 Edge Function, 3 Playwright.
- **Payments:** Stripe Checkout hold per booking, signed webhook, late-payment refund.
- **Reminders:** 24 h and 1 h before, sent once, by email and push.

![Staff week calendar](docs/screenshots/07-staff-calendar.png)

## Results

| What | Result |
|---|---|
| Double booking | impossible in the database: 100 simultaneous requests for one slot through the REST API, **1 booked, 99 rejected** (`23P01`), 1 row; all 100 answered in about **200 ms** |
| Double booking at 300 racers, with advisory lock | 8 of 8 runs: **1 booked, 299 rejected** with `23P01`, p95 under **470 ms**. CI runs both 100 and 300 racers |
| Database tests (pgTAP) | **25**: booking rules (server-set price and length, hours, past, back to back, holds, slots) and row level security (tenants, customers, anonymous) |
| Edge Function tests | **6**: checkout (RLS ownership, one session per booking), webhook (signature, duplicate event, late payment refund), reminders sent once |
| Browser tests (Playwright) | **3**: book and cancel, paid hold starts checkout, staff calendar updates live when a customer books |
| Scheduled jobs | `pg_cron`: expire unpaid holds every minute, reminders every 5 minutes through `pg_net` (returned HTTP 200 in CI) |

The booked 09:00 to 09:45 physio session removes the 09:00, 09:15 and 09:30 starts; the last start is 16:15 so the 45-minute session ends at 17:00.

## What testing found

1. **Concurrent inserts deadlocked.** Without a per-staff advisory lock, overlapping concurrent inserts waited on each other's uncommitted rows: at 300 racers, 8 of 8 runs had `40P01` errors and p95 above 10 s. With the lock in the trigger, 8 of 8 runs: 1 booked, 299 rejected with `23P01`, p95 under 470 ms.

## How it works

How double booking is prevented ([ADR 2](docs/adr/0002-no-double-booking-in-the-database.md)):

```sql
period tstzrange not null,
constraint bookings_no_overlap exclude using gist (staff_id with =, period with &&)
  where (status in ('pending_payment', 'confirmed'))
```

- A trigger sets `period` from the service duration and copies price and currency from the service; the client can send any price or status, the database ignores it. Past times, times outside working hours (business time zone) and staff who do not offer the service are rejected.
- Unpaid holds last 15 minutes, then `pg_cron` frees the slot.
- The app reads error `23P01` as "someone just took that time" and reloads the slots.
- The trigger takes a per-staff advisory lock first (see What testing found).

Security ([ADR 3](docs/adr/0003-rls-model.md)):
- RLS on all 11 tables. The catalogue is public; a booking is visible to its customer and to that business's staff.
- Customers cancel through `cancel_booking()` (24-hour rule); staff can always cancel; only owners change prices.
- Payments are written only by the Stripe webhook; Realtime streams obey the same policies.

Payments and reminders ([ADR 4](docs/adr/0004-payments.md), [ADR 5](docs/adr/0005-reminders.md)):
- Stripe Checkout per booking with an idempotency key; the webhook verifies the signature, stores each event id once, and refunds a payment that arrives after the hold expired.
- Reminders 24 h and 1 h before; each `(booking, kind, channel)` is claimed before sending, so it goes out once. Email over HTTP; push through FCM HTTP v1 when a Firebase service account is set.

Stack: Supabase CLI 3.6 (Postgres 17, GoTrue, PostgREST, Realtime, Edge runtime/Deno 2, Storage), pg_cron, pg_net, Vault, btree_gist, pgTAP; React 19, Vite 8, TypeScript 7, Tailwind 4, shadcn/ui; Stripe SDK 23 + stripe-mock; FCM HTTP v1; Playwright 1.66; GitHub Actions.

## Screenshots

Local Supabase with the seed data; one free booking made as a customer, seen by staff. Paid services start a Stripe Checkout hold; that page needs the owner's Stripe test keys.

<!-- gallery:screenshots:start -->
8 screenshots from local runs (showcase, not client data).

<table>
<tr><td width="50%" valign="top"><a href="docs/screenshots/01-catalogue.png"><img src="docs/screenshots/01-catalogue.png" alt="Catalogue: two businesses, each in its own time zone"></a><br><sub>Catalogue: two businesses, each in its own time zone</sub></td><td width="50%" valign="top"><a href="docs/screenshots/02-free-times.png"><img src="docs/screenshots/02-free-times.png" alt="Free times from available_slots for a service and staff member"></a><br><sub>Free times from available_slots for a service and staff member</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/03-booked.png"><img src="docs/screenshots/03-booked.png" alt="Booked: the slot leaves the list"></a><br><sub>Booked: the slot leaves the list</sub></td><td width="50%" valign="top"><a href="docs/screenshots/04-my-bookings.png"><img src="docs/screenshots/04-my-bookings.png" alt="My bookings: confirmed, with cancel"></a><br><sub>My bookings: confirmed, with cancel</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/05-staff-calendar-live.png"><img src="docs/screenshots/05-staff-calendar-live.png" alt="Staff calendar updates live over Realtime"></a><br><sub>Staff calendar updates live over Realtime</sub></td><td width="50%" valign="top"><a href="docs/screenshots/06-rls-policies.png"><img src="docs/screenshots/06-rls-policies.png" alt="Row level security policies in Supabase Studio"></a><br><sub>Row level security policies in Supabase Studio</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/07-staff-calendar.png"><img src="docs/screenshots/07-staff-calendar.png" alt="Staff week calendar"></a><br><sub>Staff week calendar</sub></td><td width="50%" valign="top"><a href="docs/screenshots/08-booking-page.png"><img src="docs/screenshots/08-booking-page.png" alt="Booking page: the booked 09:00 to 09:45 physio session removes the 09:00, 09:15 and 09:30 starts; last start 16:15"></a><br><sub>Booking page: the booked 09:00 to 09:45 physio session removes the 09:00, 09:15 and 09:30 starts; last start 16:15</sub></td></tr>
</table>
<!-- gallery:screenshots:end -->

## Architecture

<!-- gallery:architecture:start -->
Nine draw.io diagrams; source in `docs/diagrams/architecture.drawio`. Click for full size.

<table>
<tr><td width="33%" valign="top"><a href="docs/diagrams/1-context.png"><img src="docs/diagrams/1-context.png" alt="1. System context"></a><br><sub>1. System context</sub></td><td width="33%" valign="top"><a href="docs/diagrams/2-containers.png"><img src="docs/diagrams/2-containers.png" alt="2. Containers"></a><br><sub>2. Containers</sub></td><td width="33%" valign="top"><a href="docs/diagrams/3-deployment.png"><img src="docs/diagrams/3-deployment.png" alt="3. Deployment"></a><br><sub>3. Deployment</sub></td></tr>
<tr><td width="33%" valign="top"><a href="docs/diagrams/4-data-flow.png"><img src="docs/diagrams/4-data-flow.png" alt="4. Data flow"></a><br><sub>4. Data flow</sub></td><td width="33%" valign="top"><a href="docs/diagrams/5-sequence.png"><img src="docs/diagrams/5-sequence.png" alt="5. Sequence"></a><br><sub>5. Sequence</sub></td><td width="33%" valign="top"><a href="docs/diagrams/6-use-cases.png"><img src="docs/diagrams/6-use-cases.png" alt="6. Use cases"></a><br><sub>6. Use cases</sub></td></tr>
<tr><td width="33%" valign="top"><a href="docs/diagrams/7-modules.png"><img src="docs/diagrams/7-modules.png" alt="7. Modules"></a><br><sub>7. Modules</sub></td><td width="33%" valign="top"><a href="docs/diagrams/8-data-model.png"><img src="docs/diagrams/8-data-model.png" alt="8. ERD"></a><br><sub>8. ERD</sub></td><td width="33%" valign="top"><a href="docs/diagrams/9-state-machines.png"><img src="docs/diagrams/9-state-machines.png" alt="9. State machine"></a><br><sub>9. State machine</sub></td></tr>
</table>
<!-- gallery:architecture:end -->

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

Seed users (password `Test-local-only1`): `cora@example.test` (customer), `sam@clinic.example.test` (staff), `owner@clinic.example.test`, `owner@salon.example.test`.

## Cloud version

Local and CI: free. Hosted: Supabase Free tier covers a pilot; Pro is $25/month per project. Stripe takes its per-transaction fee; FCM is free. Deployment needs a hosted Supabase project.

## Decisions

<!-- gallery:decisions:start -->
- [1. Supabase, run locally by the CLI; no cloud project needed to build or test](docs/adr/0001-supabase-local-first.md)
- [2. Double booking is impossible in the database, not checked in the app](docs/adr/0002-no-double-booking-in-the-database.md)
- [3. Row level security on every table, tested with pgTAP](docs/adr/0003-rls-model.md)
- [4. Stripe Checkout with an idempotent webhook; holds and late payments handled](docs/adr/0004-payments.md)
- [5. Reminders: pg_cron + pg_net call an Edge Function; each reminder sent once](docs/adr/0005-reminders.md)
<!-- gallery:decisions:end -->

## Limits

- Real services need the user's accounts: Stripe test keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, no `STRIPE_API_HOST`), a Firebase service account (`FCM_SERVICE_ACCOUNT`), a hosted Supabase project for deployment.
- The Stripe Checkout page is not shown (needs the owner's Stripe test keys).
