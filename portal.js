// Opens Stripe's customer portal so a driver can update their card, see invoices or cancel.
import { J, fail, guard, stripe, getProfile, appUrl } from "../lib/common.js";

export async function POST(request) {
  const g = await guard(request, { needSub: false });
  if (g.res) return g.res;
  if (g.user.demo) return fail(400, "demo", "Not available in test mode.");
  const p = await getProfile(g.user.id);
  if (!p || !p.stripe_customer_id) return fail(404, "no_billing", "No subscription found.");
  try {
    const s = await stripe("/v1/billing_portal/sessions", { customer: p.stripe_customer_id, return_url: appUrl(request) + "/app" });
    return J({ url: s.url });
  } catch {
    return fail(502, "billing_error", "Couldn't open billing. Try again.");
  }
}
