// Starts a Stripe Checkout subscription for the signed-in driver and returns the payment page URL.
import { env, J, fail, guard, stripe, sb, getProfile, appUrl } from "../lib/common.js";

export async function POST(request) {
  const g = await guard(request, { needSub: false });
  if (g.res) return g.res;
  if (g.user.demo) return fail(400, "demo", "Not available in test mode.");
  const { user } = g;
  try {
    let profile = await getProfile(user.id);
    let customer = profile && profile.stripe_customer_id;
    if (!customer) {
      const c = await stripe("/v1/customers", { email: user.email, "metadata[user_id]": user.id });
      customer = c.id;
      await sb("/rest/v1/profiles?on_conflict=user_id", {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
        body: { user_id: user.id, stripe_customer_id: customer, status: (profile && profile.status) || "none" },
      });
    }
    const base = appUrl(request);
    const trial = Number(env("TRIAL_DAYS", "7")) || 0;
    const s = await stripe("/v1/checkout/sessions", {
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      "line_items[0][price]": env("STRIPE_PRICE_ID"),
      "line_items[0][quantity]": 1,
      "subscription_data[metadata][user_id]": user.id,
      ...(trial && !(profile && profile.status && profile.status !== "none") ? { "subscription_data[trial_period_days]": trial } : {}),
      allow_promotion_codes: "true",
      success_url: base + "/app?billing=success",
      cancel_url: base + "/app?billing=cancel",
    });
    return J({ url: s.url });
  } catch (e) {
    return fail(502, "billing_error", "Couldn't start checkout. Try again.");
  }
}
