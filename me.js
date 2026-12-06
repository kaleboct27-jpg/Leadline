// Who am I, and am I subscribed? The app calls this after sign-in to decide whether to unlock Holo.
import { env, J, guard, isSubscribed, getProfile } from "../lib/common.js";

export async function GET(request) {
  const g = await guard(request, { needSub: false });
  if (g.res) return g.res;
  if (g.user.demo) return J({ email: "Test mode", subscribed: true, status: "demo", renews: null, canManage: false });
  const subscribed = await isSubscribed(g.user);
  const p = await getProfile(g.user.id);
  return J({
    email: g.user.email,
    subscribed,
    status: env("BETA_OPEN") === "1" ? "beta" : p ? p.status : "none",
    renews: p && p.current_period_end ? p.current_period_end : null,
    canManage: !!(p && p.stripe_customer_id),
  });
}
