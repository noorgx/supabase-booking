# 2. Double booking is impossible in the database, not checked in the app

Date: 2026-12-14. Status: accepted.

## Context
"Check the slot is free, then insert" races: two customers clicking the same time both see it free.

## Decision
- `bookings.period tstzrange` with `EXCLUDE USING gist (staff_id WITH =, period WITH &&) WHERE status IN ('pending_payment','confirmed')`
  (btree_gist). Half-open ranges, so back-to-back appointments are allowed.
- A `BEFORE INSERT` trigger sets the period from the service duration, copies price and currency from the service,
  rejects past times, times outside working hours (in the business time zone) and staff who do not offer the service.
  The client cannot choose price or status.
- Unpaid holds expire after 15 minutes (`pg_cron`, every minute), which frees the slot.
- The app treats error `23P01` as "someone just took that time" and reloads the slots.

## Consequences
- Proven under load: 100 simultaneous inserts through the REST API for one slot, exactly 1 succeeds, 99 get `23P01`
  (PostgREST returns HTTP 400 for exclusion violations), one row in the table; about 200 ms for all 100.
