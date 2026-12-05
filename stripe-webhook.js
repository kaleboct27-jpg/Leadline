// Stripe tells us when someone subscribes, renews, fails to pay or cancels. We verify the signature
// ourselves (HMAC-SHA256) and keep the driver's subscription status in Supabase up to date.
import { createHmac, timingSafeEqual } from "node:crypto";
import { env, J, fail, sb } from "../lib/common.js";

export function verifyStripeSignature(raw, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const i = kv.indexOf("=");
      return [kv.slice(0, i).trim(), kv.slice(i + 1)];
    })
  );
  const t = Number(parts.t);
  if (!t || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  // Stripe may send several v1 signatures while a secret is being rolled.
  const sigs = header.split(",").filter((x) => x.trim().startsWith("v1=")).map((x) => x.trim().slice(3));
  return sigs.some((s) => {
    const a = Buffer.from(s, "utf8");
    const b = Buffer.from(expected, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

const iso = (sec) => (sec ? new Date(sec * 1000).toISOString() : null);

async function upsert(row) {
  return sb("/rest/v1/profiles?on_conflict=user_id", {
    method: "POST",
    headers: { prefer: "resolution=merge-duplicates,return=minimal" },
    body: row,
  });
}

async function userIdForCustomer(customer) {
  const r = await sb(`/rest/v1/profiles?stripe_customer_id=eq.${encodeURIComponent(customer)}&select=user_id`);
  if (!r.ok) return null;
  const rows = await r.json().catch(() => []);
  return rows && rows[0] ? rows[0].user_id : null;
}

export async function POST(request) {
  const raw = await request.text();
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), env("STRIPE_WEBHOOK_SECRET")))
    return fail(400, "bad_signature", "Invalid signature.");
  let ev;
  try {
    ev = JSON.parse(raw);
  } catch {
    return fail(400, "bad_request", "Invalid JSON.");
  }
  const o = ev.data && ev.data.object ? ev.data.object : {};

  if (ev.type === "checkout.session.completed") {
    const uid = o.client_reference_id;
    if (uid && o.customer) await upsert({ user_id: uid, stripe_customer_id: o.customer });
  } else if (["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"].includes(ev.type)) {
    const uid = (o.metadata && o.metadata.user_id) || (await userIdForCustomer(o.customer));
    if (uid) {
      const end = o.current_period_end || (o.items && o.items.data && o.items.data[0] && o.items.data[0].current_period_end);
      const r = await upsert({
        user_id: uid,
        stripe_customer_id: o.customer,
        stripe_subscription_id: o.id,
        status: ev.type === "customer.subscription.deleted" ? "canceled" : o.status,
        current_period_end: iso(end),
      });
      if (!r.ok) return fail(500, "db_error", "Couldn't save.");
    }
  }
  return J({ received: true });
}
