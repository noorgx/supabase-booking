# 4. Stripe Checkout with an idempotent webhook; holds and late payments handled

Date: 2026-12-14. Status: accepted.

## Decision
- `create-checkout` (Edge Function) reads the booking with the customer's JWT, so RLS proves ownership; one Checkout
  Session per booking (`idempotencyKey: checkout-<booking id>`). Free services skip payment and confirm at once.
- `stripe-webhook` verifies the signature (`constructEventAsync`, Web Crypto), stores each event id once
  (`payments.stripe_event_id` unique) and confirms only bookings still `pending_payment`.
- Paid after the hold expired: the payment is recorded as `refunded_late_payment` and refunded
  (idempotency key per event), because the slot may already be someone else's.
- CI and local runs use stripe-mock (official image); real test mode needs the user's Stripe test keys only.

## Consequences
- Stripe retries, double clicks and slow customers never produce double charges or ghost bookings.
