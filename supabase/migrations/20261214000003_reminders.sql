-- Reminders due now: confirmed bookings starting within 24 h (kind 24h) or 1 h (kind 1h) without a sent email.
create or replace function public.due_reminders()
returns table (id uuid, customer_id uuid, starts_at timestamptz, kind text, email text, service text, business text)
language sql stable security definer set search_path = public as $$
  select b.id, b.customer_id, b.starts_at, k.kind, u.email::text, s.name, biz.name
  from public.bookings b
  join auth.users u on u.id = b.customer_id
  join public.services s on s.id = b.service_id
  join public.businesses biz on biz.id = b.business_id
  cross join (values ('24h', interval '24 hours'), ('1h', interval '1 hour')) as k(kind, lead)
  where b.status = 'confirmed' and b.starts_at > now() and b.starts_at <= now() + k.lead
    and (k.kind = '1h' or b.starts_at > now() + interval '1 hour')          -- inside the last hour only the 1h reminder
    and not exists (select 1 from public.reminders r where r.booking_id = b.id and r.kind = k.kind and r.channel = 'email')
$$;
revoke execute on function public.due_reminders() from anon, authenticated;
