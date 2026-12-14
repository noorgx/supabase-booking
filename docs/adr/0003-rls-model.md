# 3. Row level security on every table, tested with pgTAP

Date: 2026-12-14. Status: accepted.

## Decision
- RLS on for all 11 tables. Catalogue (businesses, active staff, services, hours) is public; bookings are visible to
  their customer and to members of the business; owners manage their business; staff cannot change prices.
- Customers never UPDATE bookings: cancelling goes through `cancel_booking()` (security definer) with the 24-hour rule;
  staff can always cancel. Payments are written only by the webhook (service role).
- `available_slots()` is security definer and returns times only, never other customers' bookings.
- Realtime uses the same policies, so a staff calendar only receives its own business's changes.
- pgTAP tests impersonate users with `request.jwt.claims`: 12 RLS checks plus 13 booking-rule checks.

## Consequences
- A missing policy fails closed (no rows), and the tests show which user sees what.
