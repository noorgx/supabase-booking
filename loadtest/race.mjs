// 100 simultaneous requests for the same staff member and time, through the real REST API with a user JWT.
// Exactly one may succeed; every other request must fail with 23P01 (exclusion constraint). PostgREST answers
// that code with HTTP 400 (409 is for unique and foreign-key conflicts), so the app keys off the code, not the status.
//   node loadtest/race.mjs            (reads API_URL and ANON_KEY from `supabase status -o env` via the environment)
const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.ANON_KEY;
const N = Number(process.env.RACERS ?? 100);
if (!ANON) throw new Error("ANON_KEY not set");

async function login(email) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test-local-only1" }),
  });
  if (!r.ok) throw new Error(`login ${email}: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token;
}

const tokens = [await login("cora@example.test"), await login("dan@example.test")];
const ids = ["44444444-4444-4444-4444-444444444444", "55555555-5555-5555-5555-555555555555"];
// The first free slot on a Wednesday two weeks out, from the same function the booking page uses,
// so the test also passes on a database that earlier runs already booked into.
const d = new Date(); d.setUTCDate(d.getUTCDate() + ((3 - d.getUTCDay() + 7) % 7) + 14);
const slots = await fetch(`${API}/rest/v1/rpc/available_slots`, {
  method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${tokens[0]}`, "Content-Type": "application/json" },
  body: JSON.stringify({ p_service: "cccccccc-0000-0000-0000-000000000001", p_staff: "bbbbbbbb-0000-0000-0000-000000000001",
    p_day: d.toISOString().slice(0, 10) }),
});
if (!slots.ok) throw new Error(`available_slots: ${slots.status} ${await slots.text()}`);
const free = await slots.json();
if (free.length === 0) throw new Error(`no free slot left on ${d.toISOString().slice(0, 10)}: reset the database`);
const startsAt = new Date(free[0].starts_at).toISOString();

const started = performance.now();
const results = await Promise.all(Array.from({ length: N }, async (_, i) => {
  const t0 = performance.now();
  const r = await fetch(`${API}/rest/v1/bookings`, {
    method: "POST",
    headers: { apikey: ANON, Authorization: `Bearer ${tokens[i % 2]}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ business_id: "aaaaaaaa-0000-0000-0000-000000000001", service_id: "cccccccc-0000-0000-0000-000000000001",
      staff_id: "bbbbbbbb-0000-0000-0000-000000000001", customer_id: ids[i % 2], starts_at: startsAt, price_cents: 0, currency: "usd" }),
  });
  const body = r.ok ? "" : await r.text();
  return { status: r.status, code: body ? JSON.parse(body).code : null, ms: performance.now() - t0 };
}));
const wall = performance.now() - started;
const by = results.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});
const codes = [...new Set(results.filter(r => r.code).map(r => r.code))];
const ms = results.map(r => r.ms).sort((a, b) => a - b);
const p = q => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))].toFixed(0);
console.log(JSON.stringify({ racers: N, startsAt, statuses: by, errorCodes: codes, p50_ms: p(0.5), p95_ms: p(0.95), wall_ms: wall.toFixed(0) }));
const losers = results.filter(r => r.status !== 201);
const ok = (by[201] ?? 0) === 1 && losers.length === N - 1 && losers.every(r => r.code === "23P01");
console.log(ok ? "race ok: exactly one booking won" : "race FAILED");
process.exit(ok ? 0 : 1);
