-- Booking rules: overlap, server-set price and period, hours, past, offered services, holds, slots.
begin;
select plan(13);

-- Next Monday 10:00 UTC (clinic timezone is UTC), always in the future.
create temp table t as select (date_trunc('week', now() at time zone 'UTC') + interval '7 days' + time '10:00') at time zone 'UTC' as mon10;
grant select on t to authenticated, anon;

set local role authenticated;
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';

select lives_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency, status)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001',
         '44444444-4444-4444-4444-444444444444', mon10, 1, 'usd', 'confirmed' from t $$, 'customer books a 45-minute physio session');

select results_eq($$ select price_cents, status, upper(period) - lower(period) from bookings where customer_id = auth.uid() $$,
  $$ values (6500, 'pending_payment', interval '45 minutes') $$,
  'price, status and length come from the service, not from the client (sent 1 cent, confirmed)');

select throws_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001',
         '44444444-4444-4444-4444-444444444444', mon10 + interval '30 minutes', 0, 'usd' from t $$,
  '23P01', null, 'an overlapping booking for the same staff member is rejected by the exclusion constraint');

select lives_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002',
         '44444444-4444-4444-4444-444444444444', mon10 + interval '30 minutes', 0, 'usd' from t $$,
  'the same time with a different staff member is fine');

select lives_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001',
         '44444444-4444-4444-4444-444444444444', mon10 + interval '45 minutes', 0, 'usd' from t $$,
  'back to back (10:45 right after 10:00-10:45) is allowed: ranges are half open');

select is((select status from bookings where staff_id = 'bbbbbbbb-0000-0000-0000-000000000001' and price_cents = 0), 'confirmed',
  'a free service is confirmed at once, no payment hold');

select throws_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001',
         '44444444-4444-4444-4444-444444444444', mon10 + interval '8 hours', 0, 'usd' from t $$,
  '23514', 'outside working hours', '16:45 + 45 minutes ends after 17:00: rejected');

select throws_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001',
          '44444444-4444-4444-4444-444444444444', now() - interval '1 day', 0, 'usd') $$,
  '23514', 'cannot book in the past', 'past times are rejected');

select throws_ok($$ insert into bookings (business_id, service_id, staff_id, customer_id, starts_at, price_cents, currency)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002',
         '44444444-4444-4444-4444-444444444444', mon10 + interval '3 hours', 0, 'usd' from t $$,
  '23514', 'staff member does not offer this service', 'a staff member who does not offer the service cannot be booked');

select ok((select count(*) from available_slots('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', (select (mon10 at time zone 'UTC')::date from t))
           where starts_at = (select mon10 from t)) = 0, 'a booked time is not offered as a slot');
select ok((select count(*) from available_slots('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', (select (mon10 at time zone 'UTC')::date from t))
           where starts_at = (select mon10 + interval '2 hours' from t)) = 1, 'a free time is offered');

reset role;
update bookings set hold_expires_at = now() - interval '1 minute' where status = 'pending_payment';
select is(expire_holds(), 1, 'the expired unpaid hold is cancelled');
select ok((select count(*) from available_slots('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', (select (mon10 at time zone 'UTC')::date from t))
           where starts_at = (select mon10 from t)) = 1, 'after the hold expires, the time is bookable again');

select * from finish();
rollback;
