// Called every 5 minutes by pg_cron (pg_net) with the service role key. Sends 24h and 1h reminders once each:
// the (booking, kind, channel) primary key is claimed first, then the message goes out.
import { admin, json } from "../_shared/clients.ts";
import { fcmSend } from "./fcm.ts";

type Due = { id: string; customer_id: string; starts_at: string; kind: "24h" | "1h"; email: string; service: string; business: string };

async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  // Local and CI: Mailpit's HTTP send API. Production: set MAIL_API_URL to a provider with the same JSON shape adapter.
  const url = Deno.env.get("MAIL_API_URL") ?? "http://supabase_inbucket_supabase-booking:8025/api/v1/send";
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ From: { Email: "bookings@example.test", Name: "Bookings" }, To: [{ Email: to }], Subject: subject, Text: text }) });
  if (!r.ok) throw new Error(`mail api ${r.status}: ${await r.text()}`);
}

Deno.serve(async () => {
  const db = admin();
  const { data: due, error } = await db.rpc("due_reminders");
  if (error) return json({ error: error.message }, 500);
  const sent = { email: 0, push: 0, skipped: 0 };
  for (const d of (due ?? []) as Due[]) {
    const when = new Date(d.starts_at).toUTCString();
    const subject = `Reminder: ${d.service} at ${d.business}`;
    const { data: claim } = await db.from("reminders").insert({ booking_id: d.id, kind: d.kind, channel: "email" }).select().maybeSingle();
    if (claim) {
      try { await sendEmail(d.email, subject, `Your ${d.service} is on ${when}.`); sent.email++; }
      catch (e) { await db.from("reminders").delete().match({ booking_id: d.id, kind: d.kind, channel: "email" }); throw e; }
    } else sent.skipped++;
    const { data: tokens } = await db.from("device_tokens").select("token").eq("user_id", d.customer_id);
    if (tokens?.length && Deno.env.get("FCM_SERVICE_ACCOUNT")) {
      const { data: pushClaim } = await db.from("reminders").insert({ booking_id: d.id, kind: d.kind, channel: "push" }).select().maybeSingle();
      if (pushClaim) for (const t of tokens) { await fcmSend(t.token, subject, `Starts ${when}`); sent.push++; }
    }
  }
  return json({ due: due?.length ?? 0, ...sent });
});
