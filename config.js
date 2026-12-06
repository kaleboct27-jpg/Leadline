// Public settings the app needs at start-up. The Supabase "anon" key is designed to be public;
// what protects data is row-level security in supabase/schema.sql.
import { env, J } from "../lib/common.js";

export async function GET() {
  return J({
    supabaseUrl: env("SUPABASE_URL"),
    supabaseAnonKey: env("SUPABASE_ANON_KEY"),
    priceLabel: env("PRICE_LABEL", "$9.99 per month"),
    trialDays: Number(env("TRIAL_DAYS", "7")) || 0,
    demo: !!env("DEMO_PASSCODE"),
    beta: env("BETA_OPEN") === "1",
  });
}
