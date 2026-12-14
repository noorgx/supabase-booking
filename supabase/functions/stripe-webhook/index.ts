// Stripe -> here. Signature checked with the webhook secret (no Supabase JWT: verify_jwt is off for this function).
// Each event id is stored once, so Stripe's retries change nothing. A payment for an expired hold is refunded.
import { admin, cryptoProvider, json, stripe } from "../_shared/clients.ts";

Deno.serve(async (req) => {
  const body = await req.text();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, req.headers.get("stripe-signature") ?? "",
      Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "", undefined, cryptoProvider);
  } catch (e) {
    return json({ error: `invalid signature: ${(e as Error).message}` }, 400);
  }
  if (event.type !== "checkout.session.completed") return json({ received: true, ignored: event.type });

  const session = event.data.object as { id: string; amount_total: number; payment_intent: string | null; metadata: { booking_id?: string } };
  const bookingId = session.metadata?.booking_id;
  if (!bookingId) return json({ error: "no booking_id in metadata" }, 400);
  const db = admin();

  const { data: inserted, error } = await db.from("payments")
    .insert({ booking_id: bookingId, stripe_event_id: event.id, stripe_object_id: session.id, amount_cents: session.amount_total, status: "paid" })
    .select("id");
  if (error?.code === "23505") return json({ received: true, duplicate: true });   // same event delivered again
  if (error) return json({ error: error.message }, 500);

  const { data: confirmed } = await db.from("bookings").update({ status: "confirmed", hold_expires_at: null })
    .eq("id", bookingId).eq("status", "pending_payment").select("id");
  if (confirmed?.length) return json({ received: true, booking: "confirmed", payment: inserted?.[0]?.id });

  // Paid after the hold expired (slot may be gone): give the money back, keep the record.
  if (session.payment_intent) {
    await stripe.refunds.create({ payment_intent: session.payment_intent }, { idempotencyKey: `refund-${event.id}` });
  }
  await db.from("payments").update({ status: "refunded_late_payment" }).eq("stripe_event_id", event.id);
  return json({ received: true, booking: "not pending", refunded: Boolean(session.payment_intent) });
});
