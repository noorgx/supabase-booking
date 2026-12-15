#!/usr/bin/env bash
# Puts the Edge Functions URL (as seen from the database container) and the service key into Vault for pg_cron.
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^SERVICE_ROLE_KEY=')"
db=$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1)
kong=$(docker ps --format '{{.Names}}' | grep '^supabase_kong_' | head -1)
docker exec -i "$db" psql -U postgres -v ON_ERROR_STOP=1 -q <<SQL
delete from vault.secrets where name in ('functions_url', 'service_role_key');
select vault.create_secret('http://$kong:8000/functions/v1', 'functions_url');
select vault.create_secret('$SERVICE_ROLE_KEY', 'service_role_key');
SQL
echo "cron secrets set"
