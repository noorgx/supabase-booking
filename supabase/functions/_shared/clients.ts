// Shared clients for Edge Functions. SUPABASE_URL / keys are injected by the Edge runtime.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";
import Stripe from "npm:stripe@23.3.0";

export const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("SITE_URL") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
}

export function asUser(req: Request): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
}

// STRIPE_API_HOST/PORT/PROTOCOL point the SDK at stripe-mock locally and in CI; unset in production.
export const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "sk_test_local", {
  httpClient: Stripe.createFetchHttpClient(),
  ...(Deno.env.get("STRIPE_API_HOST") ? {
    host: Deno.env.get("STRIPE_API_HOST"), port: Deno.env.get("STRIPE_API_PORT") ?? "12111",
    protocol: (Deno.env.get("STRIPE_API_PROTOCOL") ?? "http") as "http" | "https",
  } : {}),
});
export const cryptoProvider = Stripe.createSubtleCryptoProvider();
