# 5. Reminders: pg_cron + pg_net call an Edge Function; each reminder sent once

Date: 2026-12-14. Status: accepted.

## Decision
- `pg_cron` runs `invoke_reminders()` every 5 minutes; it calls `send-reminders` with `pg_net`. The function URL and
  service key come from Supabase Vault (`scripts/setup-cron-secrets.sh`), never from a migration.
- `due_reminders()` lists confirmed bookings inside 24 h or 1 h without a sent email. The function claims the
  `(booking, kind, channel)` row first, then sends, and releases the claim if sending fails.
- Email over HTTP (Mailpit's send API locally, a provider API in production). Push through Firebase Cloud Messaging
  HTTP v1 with a service-account JWT signed by Web Crypto, enabled when `FCM_SERVICE_ACCOUNT` is set (user's project).

## Consequences
- Overlapping cron runs and retries cannot send a reminder twice (tested: second run sends 0).
