-- Every 5 minutes pg_cron asks the send-reminders Edge Function to run (pg_net HTTP POST).
-- The function URL and the service key are read from Vault, never stored in a migration; without them the job is a no-op.
create extension if not exists pg_net;

create or replace function public.invoke_reminders() returns bigint
language plpgsql security definer set search_path = public as $$
declare
  url text := (select decrypted_secret from vault.decrypted_secrets where name = 'functions_url');
  key text := (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key');
begin
  if url is null or key is null then return null; end if;
  return net.http_post(url := url || '/send-reminders', body := '{}'::jsonb,
                       headers := jsonb_build_object('Authorization', 'Bearer ' || key, 'Content-Type', 'application/json'));
end $$;
revoke execute on function public.invoke_reminders() from anon, authenticated;

select cron.schedule('send-booking-reminders', '*/5 * * * *', $$select public.invoke_reminders()$$);
