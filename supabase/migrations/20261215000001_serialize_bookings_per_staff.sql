-- Serialize booking inserts per staff member: overlapping concurrent inserts deadlocked under the exclusion
-- constraint (race test: 40P01, then statement timeouts and PostgREST pool timeouts).
create or replace function public.prepare_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  svc public.services%rowtype;
  tz text;
  local_start timestamp;
  local_end timestamp;
begin
  -- One booking check at a time per staff member. Without this, concurrent inserts of overlapping periods
  -- wait on each other's uncommitted rows under the exclusion constraint and deadlock (40P01); queued, the
  -- losers get the clean 23P01 the app expects. Bookings for one person are rare enough to serialize.
  perform pg_advisory_xact_lock(hashtextextended('bookings:' || new.staff_id::text, 0));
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
