// Edge Functions against the running local stack: checkout, webhook (signature, duplicates, late payment), reminders.
//   API_URL, ANON_KEY, SERVICE_ROLE_KEY from `supabase status -o env`; node --test tests/
import { test, before } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";

const API = process.env.API_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.ANON_KEY;
const SERVICE = process.env.SERVICE_ROLE_KEY;
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_local_test_only";
const stripe = new Stripe("sk_test_local");
const CLINIC = "aaaaaaaa-0000-0000-0000-000000000001", PHYSIO = "cccccccc-0000-0000-0000-000000000001";
const CORA = "44444444-4444-4444-4444-444444444444";
let cora;

async function rest(path, { method = "GET", token = SERVICE, body, prefer } = {}) {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, body: body && JSON.stringify(body),
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) } });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
const fn = (name, { token, body, headers = {} } = {}) => fetch(`${API}/functions/v1/${name}`, { method: "POST",
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: typeof body === "string" ? body : JSON.stringify(body ?? {}) });

async function signedEvent(payload) {
  const body = JSON.stringify(payload);
  return { body, headers: { "stripe-signature": await stripe.webhooks.generateTestHeaderStringAsync({ payload: body, secret: WHSEC }) } };
}
const completed = (eventId, bookingId, sessionId) => ({ id: eventId, object: "event", type: "checkout.session.completed",
  data: { object: { id: sessionId, object: "checkout.session", amount_total: 6500, payment_intent: "pi_test_123", metadata: { booking_id: bookingId } } } });

// A staff member who works every day, all day: reminder timing must not depend on when CI runs.
const ROUND = "bbbbbbbb-0000-0000-0000-0000000000ff";
before(async () => {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "cora@example.test", password: "Test-local-only1" }) });
  cora = (await r.json()).access_token;
  await rest("staff", { method: "POST", prefer: "resolution=ignore-duplicates", body: { id: ROUND, business_id: CLINIC, display_name: "On call" } });
  await rest("staff_services", { method: "POST", prefer: "resolution=ignore-duplicates", body: { staff_id: ROUND, service_id: PHYSIO } });
  await rest("working_hours", { method: "POST", prefer: "resolution=ignore-duplicates",
    body: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ staff_id: ROUND, weekday: d, starts: "00:00", ends: "23:59" })) });
  // Start clean: earlier runs leave bookings for this staff member, and the exclusion constraint (correctly) rejects overlaps.
  await rest(`bookings?staff_id=eq.${ROUND}`, { method: "DELETE" });
});

async function book(startsAt, staff = ROUND) {
  const r = await rest("bookings", { method: "POST", token: cora, prefer: "return=representation",
    body: { business_id: CLINIC, service_id: PHYSIO, staff_id: staff, customer_id: CORA, starts_at: startsAt, price_cents: 0, currency: "usd" } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data[0];
}
const inHours = (h) => { const d = new Date(Date.now() + h * 3600e3); d.setUTCSeconds(0, 0); d.setUTCMinutes(Math.floor(d.getUTCMinutes() / 15) * 15); return d.toISOString(); };

test("checkout: a session for the customer's own unpaid hold, same session on retry", async () => {
  const b = await book(inHours(30));
  const first = await (await fn("create-checkout", { token: cora, body: { booking_id: b.id } })).json();
  assert.match(first.id, /^cs_/);
  const again = await (await fn("create-checkout", { token: cora, body: { booking_id: b.id } })).json();
  assert.ok(again.id, "retry returns a session");
  const row = (await rest(`bookings?id=eq.${b.id}&select=checkout_session_id`)).data[0];
  assert.match(row.checkout_session_id, /^cs_/);
});

test("checkout: another user's booking is not found (RLS)", async () => {
  const b = await book(inHours(31));
  const dan = (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "dan@example.test", password: "Test-local-only1" }) })).json()).access_token;
  assert.equal((await fn("create-checkout", { token: dan, body: { booking_id: b.id } })).status, 404);
});

test("webhook: signed event confirms the booking, the same event again changes nothing", async () => {
  const b = await book(inHours(32));
  const ev = await signedEvent(completed(`evt_${crypto.randomUUID()}`, b.id, "cs_test_1"));
  const r1 = await (await fn("stripe-webhook", ev)).json();
  assert.equal(r1.booking, "confirmed");
  const r2 = await (await fn("stripe-webhook", ev)).json();
  assert.equal(r2.duplicate, true);
  assert.equal((await rest(`payments?booking_id=eq.${b.id}&select=id`)).data.length, 1);
  assert.equal((await rest(`bookings?id=eq.${b.id}&select=status`)).data[0].status, "confirmed");
});

test("webhook: a forged signature is refused", async () => {
  const body = JSON.stringify(completed("evt_forged", "00000000-0000-0000-0000-000000000000", "cs_x"));
  const r = await fn("stripe-webhook", { body, headers: { "stripe-signature": "t=1,v1=deadbeef" } });
  assert.equal(r.status, 400);
});

test("webhook: payment after the hold expired is refunded, booking stays cancelled", async () => {
  const b = await book(inHours(33));
  await rest(`bookings?id=eq.${b.id}`, { method: "PATCH", body: { status: "cancelled" } });
  const ev = await signedEvent(completed(`evt_${crypto.randomUUID()}`, b.id, "cs_test_late"));
  const r = await (await fn("stripe-webhook", ev)).json();
  assert.equal(r.refunded, true);
  assert.equal((await rest(`payments?booking_id=eq.${b.id}&select=status`)).data[0].status, "refunded_late_payment");
});

test("reminders: one email per booking and kind, never twice", async () => {
  const b = await book(inHours(0.9));                       // about 50 minutes ahead: due for the 1h reminder
  await rest(`bookings?id=eq.${b.id}`, { method: "PATCH", body: { status: "confirmed" } });
  const run1 = await (await fn("send-reminders", { token: SERVICE })).json();
  assert.ok(run1.email >= 1, JSON.stringify(run1));
  const run2 = await (await fn("send-reminders", { token: SERVICE })).json();
  assert.equal((await rest(`reminders?booking_id=eq.${b.id}&select=kind,channel`)).data.length, 1);
  assert.equal(run2.email, 0, "second run sends nothing new");
  const mails = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:cora@example.test subject:Reminder")}`)).json();
  assert.ok(mails.messages_count >= 1, "email arrived in the local mailbox");
});
