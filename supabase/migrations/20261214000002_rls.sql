-- Row level security: who can see and change what. Every table has RLS on; nothing is open by default.
create or replace function public.is_member(p_business uuid, p_roles text[] default array['owner', 'staff'])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.business_id = p_business and m.user_id = auth.uid() and m.role = any (p_roles))
$$;

alter table public.businesses enable row level security;
alter table public.members enable row level security;
alter table public.staff enable row level security;
alter table public.services enable row level security;
alter table public.staff_services enable row level security;
alter table public.working_hours enable row level security;
alter table public.profiles enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.device_tokens enable row level security;
alter table public.reminders enable row level security;

-- Public catalogue: anyone (including anonymous visitors) can read what is bookable.
create policy "catalogue: read businesses" on public.businesses for select using (true);
create policy "catalogue: read active staff" on public.staff for select using (active or public.is_member(business_id));
create policy "catalogue: read services" on public.services for select using (true);
create policy "catalogue: read staff services" on public.staff_services for select using (true);
create policy "catalogue: read hours" on public.working_hours for select using (true);

-- Owners manage their business.
create policy "owner: update business" on public.businesses for update using (public.is_member(id, array['owner']));
create policy "owner: manage staff" on public.staff for all using (public.is_member(business_id, array['owner']))
  with check (public.is_member(business_id, array['owner']));
create policy "owner: manage services" on public.services for all using (public.is_member(business_id, array['owner']))
  with check (public.is_member(business_id, array['owner']));
create policy "owner: manage staff services" on public.staff_services for all
  using (public.is_member((select business_id from public.staff where id = staff_id), array['owner']))
  with check (public.is_member((select business_id from public.staff where id = staff_id), array['owner']));
create policy "owner: manage hours" on public.working_hours for all
  using (public.is_member((select business_id from public.staff where id = staff_id), array['owner']))
  with check (public.is_member((select business_id from public.staff where id = staff_id), array['owner']));
create policy "members: read own business members" on public.members for select using (public.is_member(business_id));

-- Profiles: your own.
create policy "profile: own" on public.profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Bookings: customers see and create their own; staff and owners see their business.
create policy "bookings: customer reads own" on public.bookings for select using (customer_id = auth.uid());
create policy "bookings: business reads" on public.bookings for select using (public.is_member(business_id));
create policy "bookings: customer creates own" on public.bookings for insert to authenticated
  with check (customer_id = auth.uid());
create policy "bookings: staff update status" on public.bookings for update using (public.is_member(business_id))
  with check (public.is_member(business_id));
-- Customers change bookings only through cancel_booking() below, never by direct UPDATE.

-- Payments and reminders: written by Edge Functions with the service role; owners can read payments.
create policy "payments: owner reads" on public.payments for select using (
  public.is_member((select business_id from public.bookings where id = booking_id), array['owner']));
create policy "devices: own tokens" on public.device_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The only way a customer changes a booking: cancel their own, at least 24 hours ahead (staff can always cancel).
create or replace function public.cancel_booking(p_booking uuid) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare b public.bookings%rowtype;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'booking not found' using errcode = 'P0002'; end if;
  if b.customer_id <> auth.uid() and not public.is_member(b.business_id) then
    raise exception 'not your booking' using errcode = '42501';
  end if;
  if b.status not in ('pending_payment', 'confirmed') then return b; end if;   -- cancelling twice changes nothing
  if b.customer_id = auth.uid() and not public.is_member(b.business_id) and lower(b.period) < now() + interval '24 hours' then
    raise exception 'customers can cancel up to 24 hours before the appointment' using errcode = '23514';
  end if;
  update public.bookings set status = 'cancelled' where id = p_booking returning * into b;
  return b;
end $$;

grant execute on function public.available_slots(uuid, uuid, date, int) to anon, authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
revoke execute on function public.expire_holds() from anon, authenticated;

-- Staff photos: public read, owners write under their business folder.
insert into storage.buckets (id, name, public) values ('staff-photos', 'staff-photos', true) on conflict do nothing;
create policy "staff photos: owners upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'staff-photos' and public.is_member(((storage.foldername(name))[1])::uuid, array['owner']));
