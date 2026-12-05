// Lets a driver delete their account and everything Holo knows about them (required for a public app).
import { J, fail, guard, sb, stripe, getProfile } from "../lib/common.js";

export async function POST(request) {
  const g = await guard(request, { needSub: false });
  if (g.res) return g.res;
  if (g.user.demo) return fail(400, "demo", "Not available in test mode.");
  const id = g.user.id;
  try {
    const p = await getProfile(id);
    if (p && p.stripe_customer_id) {
      const subs = await stripe("/v1/subscriptions", { customer: p.stripe_customer_id, status: "all", limit: 20 }, "GET");
      for (const s of subs.data || []) if (!["canceled", "incomplete_expired"].includes(s.status)) await stripe("/v1/subscriptions/" + s.id, {}, "DELETE");
    }
  } catch {
    return fail(502, "billing_error", "Couldn't cancel the subscription, so nothing was deleted. Try again.");
  }
  for (const t of ["holo_memory", "usage", "profiles"]) await sb(`/rest/v1/${t}?user_id=eq.${id}`, { method: "DELETE" });
  const r = await sb(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
  if (!r.ok) return fail(500, "delete_failed", "Couldn't finish deleting. Contact support.");
  return J({ deleted: true });
}
