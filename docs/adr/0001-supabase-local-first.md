# 1. Supabase, run locally by the CLI; no cloud project needed to build or test

Date: 2026-12-14. Status: accepted.

## Decision
- Supabase CLI 3.6 starts Postgres 17, Auth, PostgREST, Realtime, Storage, the Edge runtime and Mailpit in Docker.
  Studio, analytics and the image proxy are left out locally to save memory.
- Everything is code: `supabase/migrations`, `supabase/seed.sql`, `supabase/functions`, `supabase/tests`.
- One change to the generated `supabase/config.jsonc`: `functions.stripe-webhook.verify_jwt = false`, because Stripe
  cannot send a Supabase JWT; the function verifies Stripe's signature instead. Other CLI suggestions printed during
  setup (the experimental local stack) were not applied.

## Consequences
- `supabase db push` and `supabase functions deploy` move the same code to a hosted project; secrets go to the
  project's secret store, not the repo.
