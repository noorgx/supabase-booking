-- Local seed: two businesses, owners, staff, customers. Test users only (example.test), password "Test-local-only1".
-- The auth server reads the token columns as strings: they must be '' rather than NULL, or sign-in fails.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt('Test-local-only1', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', name),
       now(), now(), '', '', '', ''
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'owner@clinic.example.test', 'Dr. Ana Owner'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'sam@clinic.example.test', 'Sam Staff'),
  ('33333333-3333-3333-3333-333333333333'::uuid, 'owner@salon.example.test', 'Lia Salon'),
  ('44444444-4444-4444-4444-444444444444'::uuid, 'cora@example.test', 'Cora Customer'),
  ('55555555-5555-5555-5555-555555555555'::uuid, 'dan@example.test', 'Dan Customer')
) as u(id, email, name);
insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now() from auth.users;

insert into public.businesses (id, name, slug, kind, timezone) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Riverside Clinic', 'riverside-clinic', 'clinic', 'UTC'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Studio Lia Hair', 'studio-lia', 'salon', 'Europe/Berlin');
insert into public.members values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'staff'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '33333333-3333-3333-3333-333333333333', 'owner');
insert into public.staff (id, business_id, user_id, display_name) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Sam (physio)'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', null, 'Dr. Ana'),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002', '33333333-3333-3333-3333-333333333333', 'Lia');
insert into public.services (id, business_id, name, duration_min, price_cents, currency) values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Physio session', 45, 6500, 'usd'),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Free consultation', 15, 0, 'usd'),
  ('cccccccc-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002', 'Haircut', 30, 3800, 'eur');
insert into public.staff_services values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000002'),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003');
-- Monday to Friday 09:00-17:00 for everyone.
insert into public.working_hours (staff_id, weekday, starts, ends)
select s.id, d, '09:00', '17:00' from public.staff s, generate_series(1, 5) d;
insert into public.profiles (user_id, full_name) select id, raw_user_meta_data->>'full_name' from auth.users;
