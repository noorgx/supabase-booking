// POST {booking_id} with the customer's JWT -> Stripe Checkout Session for an unpaid hold.
// The booking is read with the caller's token, so RLS proves it is theirs. One session per booking (idempotency key).
import { admin, asUser, cors, json, stripe } from "../_shared/clients.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { booking_id } = await req.json().catch(() => ({}));
  if (!booking_id) return json({ error: "booking_id required" }, 400);

  const { data: b, error } = await asUser(req).from("bookings")
    .select("id, status, price_cents, currency, hold_expires_at, checkout_session_id, services(name), businesses(name)")
    .eq("id", booking_id).maybeSingle();
  if (error) return json({ error: error.message }, 400);
  if (!b) return json({ error: "booking not found" }, 404);
  if (b.status !== "pending_payment") return json({ error: `booking is ${b.status}` }, 409);
  if (b.hold_expires_at && new Date(b.hold_expires_at) < new Date()) return json({ error: "hold expired, book again" }, 409);

  const site = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: b.currency, unit_amount: b.price_cents,
      product_data: { name: `${(b.services as { name: string }).name} at ${(b.businesses as { name: string }).name}` } } }],
    metadata: { booking_id: b.id },
    success_url: `${site}/bookings/${b.id}?paid=1`,
    cancel_url: `${site}/bookings/${b.id}?cancelled=1`,
  }, { idempotencyKey: `checkout-${b.id}` });

  await admin().from("bookings").update({ checkout_session_id: session.id }).eq("id", b.id);
  return json({ id: session.id, url: session.url });
});
