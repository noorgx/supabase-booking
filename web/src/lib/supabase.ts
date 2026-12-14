import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321",
  import.meta.env.VITE_SUPABASE_ANON_KEY ?? "",
);

export type Booking = {
  id: string; business_id: string; service_id: string; staff_id: string; customer_id: string;
  starts_at: string; period: string; status: string; price_cents: number; currency: string;
  services?: { name: string; duration_min: number } | null; staff?: { display_name: string } | null;
  businesses?: { name: string } | null;
};

export const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

export const timeLabel = (iso: string, tz = "UTC") =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
