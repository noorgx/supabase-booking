import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const API = process.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.VITE_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SERVICE_ROLE_KEY!;
const admin = createClient(API, SERVICE, { auth: { persistSession: false } });

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Test-local-only1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: /Sign out/ })).toBeVisible();
}

// A weekday at least 3 days out, so the 24-hour cancel rule never interferes.
function futureWeekday(): string {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + 3);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

test.beforeEach(async () => {
  await admin.from("bookings").delete().neq("id", "00000000-0000-0000-0000-000000000000");
});

test("customer books a free consultation, sees it, cancels it", async ({ page }) => {
  await signIn(page, "cora@example.test");
  await page.goto("/b/riverside-clinic");
  await page.getByLabel("Service").selectOption({ label: "Free consultation · 15 min · free" });
  await page.getByLabel("With").selectOption({ label: "Dr. Ana" });
  await page.getByLabel("Day").fill(futureWeekday());
  const slots = page.getByTestId("slots").getByRole("button");
  await expect(slots.first()).toBeVisible();
  const before = await slots.count();
  await slots.first().click();
  await expect(page.getByRole("status")).toHaveText("Booked. See you then.");
  await expect(slots).toHaveCount(before - 1);                  // the time is no longer offered

  await page.goto("/me");
  await expect(page.getByText("Free consultation with Dr. Ana")).toBeVisible();
  await expect(page.getByText("confirmed")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("cancelled")).toBeVisible();
});

test("paid service: the slot is held and checkout starts", async ({ page }) => {
  await signIn(page, "cora@example.test");
  await page.goto("/b/riverside-clinic");
  await page.getByLabel("Service").selectOption({ label: "Physio session · 45 min · $65.00" });
  await page.getByLabel("With").selectOption({ label: "Sam (physio)" });
  await page.getByLabel("Day").fill(futureWeekday());
  const checkout = page.waitForResponse((r) => r.url().includes("/functions/v1/create-checkout"));
  await page.getByTestId("slots").getByRole("button").first().click();
  expect((await checkout).status()).toBe(200);
  const { data } = await admin.from("bookings").select("status, price_cents, checkout_session_id").single();
  expect(data).toMatchObject({ status: "pending_payment", price_cents: 6500 });
  expect(data!.checkout_session_id).toMatch(/^cs_/);
});

test("staff calendar updates live when a customer books (Realtime + RLS)", async ({ page }) => {
  await signIn(page, "sam@clinic.example.test");
  await page.goto("/staff");
  await expect(page.getByTestId("live")).toHaveText("live");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("booking")).toHaveCount(0);

  // Next week's Wednesday 10:00 UTC, booked by Cora through the API while the staff page is open.
  const monday = new Date(); monday.setUTCHours(0, 0, 0, 0); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) + 7);
  const wed10 = new Date(monday.getTime() + 2 * 864e5 + 10 * 36e5).toISOString();
  const cora = createClient(API, ANON, { auth: { persistSession: false } });
  await cora.auth.signInWithPassword({ email: "cora@example.test", password: "Test-local-only1" });
  const { error } = await cora.from("bookings").insert({ business_id: "aaaaaaaa-0000-0000-0000-000000000001", service_id: "cccccccc-0000-0000-0000-000000000002",
    staff_id: "bbbbbbbb-0000-0000-0000-000000000001", customer_id: "44444444-4444-4444-4444-444444444444", starts_at: wed10, price_cents: 0, currency: "usd" });
  expect(error).toBeNull();
  await expect(page.getByTestId("booking")).toHaveCount(1);     // appears without a reload
  await expect(page.getByTestId("booking")).toContainText("Free consultation");
});
