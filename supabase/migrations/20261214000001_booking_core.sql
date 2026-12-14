-- Booking core: businesses, staff, services, hours, bookings. Double booking is impossible at the database level.
create extension if not exists btree_gist;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  kind text not null check (kind in ('clinic', 'salon', 'agency')),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now()
);

create table public.members (               -- who runs a business
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  primary key (business_id, user_id)
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid references auth.users on delete set null,
  display_name text not null,
  photo_path text,                          -- storage: staff-photos/<business>/<staff>.jpg
  active boolean not null default true
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null,
  duration_min int not null check (duration_min between 5 and 480),
  price_cents int not null check (price_cents >= 0),
  currency text not null default 'usd'
);

create table public.staff_services (
  staff_id uuid not null references public.staff on delete cascade,
  service_id uuid not null references public.services on delete cascade,
  primary key (staff_id, service_id)
);

create table public.working_hours (       -- local time of the business
  staff_id uuid not null references public.staff on delete cascade,
  weekday int not null check (weekday between 0 and 6),   -- 0 = Sunday
  starts time not null,
  ends time not null check (ends > starts),
  primary key (staff_id, weekday, starts)
);

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  phone text
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  service_id uuid not null references public.services,
  staff_id uuid not null references public.staff,
  customer_id uuid not null references auth.users on delete cascade,
  starts_at timestamptz not null,
  period tstzrange not null,                -- set by trigger from the service duration
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'confirmed', 'cancelled', 'completed', 'no_show')),
  price_cents int not null,                 -- copied from the service by trigger, never from the client
  currency text not null,
  hold_expires_at timestamptz,              -- unpaid holds free the slot after 15 minutes
  checkout_session_id text unique,
  note text,
  created_at timestamptz not null default now(),
  -- The guarantee: one staff member, one active booking per moment, whatever the concurrency.
  constraint bookings_no_overlap exclude using gist (staff_id with =, period with &&)
    where (status in ('pending_payment', 'confirmed'))
);
create index bookings_business_time on public.bookings (business_id, starts_at);
create index bookings_customer on public.bookings (customer_id, starts_at desc);

create table public.payments (             -- written by the Stripe webhook only
  id bigserial primary key,
  booking_id uuid not null references public.bookings on delete cascade,
  stripe_event_id text not null unique,     -- idempotency: Stripe retries deliver the same event id
  stripe_object_id text not null,
  amount_cents int not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table public.device_tokens (        -- Firebase Cloud Messaging registration tokens
  token text primary key,
  user_id uuid not null references auth.users on delete cascade,
  platform text not null check (platform in ('web', 'android', 'ios')),
  updated_at timestamptz not null default now()
);

create table public.reminders (            -- one row per (booking, kind, channel): never sent twice
  booking_id uuid not null references public.bookings on delete cascade,
  kind text not null check (kind in ('24h', '1h')),
  channel text not null check (channel in ('email', 'push')),
  sent_at timestamptz not null default now(),
  primary key (booking_id, kind, channel)
);

-- Server-side booking rules: period and price come from the service; the slot must sit inside working hours,
-- in the future, with a staff member who offers the service.
create or replace function public.prepare_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  svc public.services%rowtype;
  tz text;
  local_start timestamp;
  local_end timestamp;
begin
  select * into svc from public.services where id = new.service_id;
  if svc.id is null or svc.business_id <> new.business_id then
    raise exception 'service does not belong to this business' using errcode = '23514';
  end if;
  if not exists (select 1 from public.staff_services ss join public.staff s on s.id = ss.staff_id
                 where ss.staff_id = new.staff_id and ss.service_id = new.service_id and s.active and s.business_id = new.business_id) then
    raise exception 'staff member does not offer this service' using errcode = '23514';
  end if;
  if new.starts_at < now() then
    raise exception 'cannot book in the past' using errcode = '23514';
  end if;
  select timezone into tz from public.businesses where id = new.business_id;
  local_start := new.starts_at at time zone tz;
  local_end := local_start + make_interval(mins => svc.duration_min);
  if not exists (select 1 from public.working_hours w where w.staff_id = new.staff_id
                 and w.weekday = extract(dow from local_start)::int
                 and local_start::time >= w.starts and local_end::time <= w.ends and local_end::date = local_start::date) then
    raise exception 'outside working hours' using errcode = '23514';
  end if;
  new.period := tstzrange(new.starts_at, new.starts_at + make_interval(mins => svc.duration_min), '[)');
  new.price_cents := svc.price_cents;
  new.currency := svc.currency;
  new.status := case when svc.price_cents = 0 then 'confirmed' else 'pending_payment' end;
  new.hold_expires_at := case when svc.price_cents = 0 then null else now() + interval '15 minutes' end;
  return new;
end $$;

create trigger bookings_prepare before insert on public.bookings
  for each row execute function public.prepare_booking();

-- Free start times for a service, staff member and local day: shows times, never other people's bookings.
create or replace function public.available_slots(p_service uuid, p_staff uuid, p_day date, p_step_min int default 15)
returns table (starts_at timestamptz)
language sql stable security definer set search_path = public as $$
  with svc as (select s.duration_min, b.timezone from public.services s join public.businesses b on b.id = s.business_id where s.id = p_service),
  candidates as (
    select (p_day + w.starts + make_interval(mins => g * p_step_min)) at time zone svc.timezone as starts_at, svc.duration_min
    from public.working_hours w, svc,
         generate_series(0, (extract(epoch from (w.ends - w.starts)) / 60 / p_step_min)::int) g
    where w.staff_id = p_staff and w.weekday = extract(dow from p_day)::int
      and w.starts + make_interval(mins => g * p_step_min + svc.duration_min) <= w.ends
  )
  select c.starts_at from candidates c
  where c.starts_at > now()
    and not exists (select 1 from public.bookings bk where bk.staff_id = p_staff
                    and bk.status in ('pending_payment', 'confirmed')
                    and bk.period && tstzrange(c.starts_at, c.starts_at + make_interval(mins => c.duration_min), '[)'))
  order by 1
$$;

-- Unpaid holds expire so abandoned checkouts do not block the calendar.
create or replace function public.expire_holds() returns int
language sql security definer set search_path = public as $$
  with expired as (update public.bookings set status = 'cancelled'
                   where status = 'pending_payment' and hold_expires_at < now() returning 1)
  select count(*)::int from expired
$$;

create extension if not exists pg_cron;
select cron.schedule('expire-booking-holds', '* * * * *', $$select public.expire_holds()$$);

-- Live calendar: staff screens subscribe to booking changes (RLS applies to Realtime too).
alter publication supabase_realtime add table public.bookings;
