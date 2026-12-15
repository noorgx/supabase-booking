-- Row level security: tenants, customers and anonymous visitors see only what they should.
begin;
select plan(12);

create temp table t as select (date_trunc('week', now() at time zone 'UTC') + interval '7 days' + time '13:00') at time zone 'UTC' as mon13;
grant select on t to authenticated, anon;
-- Cora books at the clinic; Dan books at the salon (as service role, so both exist before the RLS checks).
insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', mon13, 0, 'usd' from t;
insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
select 'aaaaaaaa-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000003', '55555555-5555-5555-5555-555555555555', mon13, 0, 'eur' from t;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from services), 3, 'anonymous visitors can read the service catalogue');
select is((select count(*)::int from bookings), 0, 'anonymous visitors cannot read bookings');

set local role authenticated;
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';
select is((select count(*)::int from bookings), 1, 'a customer sees only their own booking');
select is_empty($$ update bookings set status = 'confirmed' returning id $$, 'a customer cannot update a booking directly');
select throws_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002',
         '55555555-5555-5555-5555-555555555555', mon13, 0, 'usd' from t $$,
  '42501', null, 'a customer cannot create a booking for someone else');
select is((select status from cancel_booking((select id from bookings limit 1))), 'cancelled', 'a customer can cancel their own booking more than 24 hours ahead');
select throws_ok($$ insert into payments (booking_id, stripe_event_id, stripe_object_id, amount_cents, status)
  select id, 'evt_fake', 'cs_fake', 1, 'paid' from bookings limit 1 $$, '42501', null, 'a customer cannot write payment records');

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select count(*)::int from bookings), 1, 'clinic staff see clinic bookings');
select is((select count(*)::int from bookings where business_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 0, 'clinic staff cannot see the salon''s bookings');
select is_empty($$ update services set price_cents = 1 where business_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning id $$,
  'staff (not owners) cannot change prices');

set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
select is_empty($$ update services set price_cents = 1 where business_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning id $$,
  'the salon owner cannot change the clinic''s prices');
select isnt_empty($$ update services set price_cents = 4000 where business_id = 'aaaaaaaa-0000-0000-0000-000000000002' returning id $$,
  'the salon owner can change their own prices');

select * from finish();
rollback;
