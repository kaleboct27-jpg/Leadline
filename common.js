// Shared helpers for LeadLine's serverless API. No third-party packages: everything talks to
// Supabase, Anthropic, ElevenLabs and Stripe over plain fetch so there is nothing to install.

import { timingSafeEqual } from "node:crypto";

export const env = (k, d = "") => (process.env[k] === undefined || process.env[k] === "" ? d : process.env[k]);

export const J = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

export const fail = (status, code, message) => J({ error: { code, message } }, status);

const SB = () => env("SUPABASE_URL").replace(/\/$/, "");

// Call Supabase (PostgREST / GoTrue). Uses the service-role key unless a user token is given.
export function sb(path, { method = "GET", body, token, headers = {} } = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(SB() + path, {
    method,
    headers: {
      apikey: key,
      authorization: "Bearer " + (token || key),
      "content-type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// Who is calling? Verifies the driver's Supabase access token. Returns {id,email} or null.
// Test mode: if DEMO_PASSCODE is set, a request carrying that passcode counts as a signed-in, subscribed
// "demo" driver, with no Supabase or Stripe needed. Remove DEMO_PASSCODE before a public launch.
function demoOk(request) {
  const want = env("DEMO_PASSCODE");
  const got = request.headers.get("x-demo-passcode") || "";
  if (!want || !got) return false;
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function getUser(request) {
  if (demoOk(request)) return { id: "demo", email: "test mode", demo: true };
  const m = (request.headers.get("authorization") || "").match(/^Bearer (.+)$/i);
  if (!m) return null;
  let r;
  try {
    r = await fetch(SB() + "/auth/v1/user", {
      headers: { apikey: env("SUPABASE_ANON_KEY"), authorization: "Bearer " + m[1] },
    });
  } catch {
    return null;
  }
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id ? { id: u.id, email: String(u.email || "").toLowerCase() } : null;
}

// Does this driver have an active subscription (or a free pass)?
export async function isSubscribed(user) {
  if (user.demo) return true;
  if (env("BETA_OPEN") === "1") return true; // free beta: any signed-in driver counts as subscribed
  const free = env("FREE_EMAILS").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  if (free.includes(user.email)) return true;
  const r = await sb(`/rest/v1/profiles?user_id=eq.${user.id}&select=status,current_period_end`);
  if (!r.ok) return false;
  const rows = await r.json().catch(() => []);
  const p = rows && rows[0];
  if (!p || !["active", "trialing"].includes(p.status)) return false;
  // A few days of grace if a webhook is late, never more.
  if (p.current_period_end && new Date(p.current_period_end).getTime() < Date.now() - 3 * 864e5) return false;
  return true;
}

// Count usage for today and say whether the driver is still under their daily limits.
const demoUse = { day: "", ai: 0, tts: 0 };
export async function bump(user, ai, tts) {
  if (user.demo) {
    // Best effort only: counts live in this server instance's memory.
    const d = new Date().toISOString().slice(0, 10);
    if (demoUse.day !== d) Object.assign(demoUse, { day: d, ai: 0, tts: 0 });
    if (demoUse.ai + ai > Number(env("AI_DAILY_LIMIT", "300")) || demoUse.tts + tts > Number(env("TTS_DAILY_CHARS", "8000"))) return false;
    demoUse.ai += ai;
    demoUse.tts += tts;
    return true;
  }
  const r = await sb("/rest/v1/rpc/bump_usage", {
    method: "POST",
    body: {
      p_user: user.id,
      p_ai: ai,
      p_tts: tts,
      p_ai_limit: Number(env("AI_DAILY_LIMIT", "300")),
      p_tts_limit: Number(env("TTS_DAILY_CHARS", "8000")),
    },
  });
  if (!r.ok) return false; // fail closed: never spend money if we cannot count it
  return (await r.json().catch(() => false)) === true;
}

// One gate for paid endpoints. Returns {user} on success or a Response to send back.
export async function guard(request, { ai = 0, tts = 0, needSub = true } = {}) {
  const user = await getUser(request);
  if (!user) return { res: fail(401, "sign_in_required", "Please sign in.") };
  if (needSub && !(await isSubscribed(user)))
    return { res: fail(402, "subscription_required", "An active subscription is required.") };
  if (ai || tts) {
    if (!(await bump(user, ai, tts)))
      return { res: fail(429, "daily_limit", "You've reached today's limit. It resets tomorrow.") };
  }
  return { user };
}

export const appUrl = (request) => (env("APP_URL") || new URL(request.url).origin).replace(/\/$/, "");

// Stripe REST helper (form-encoded).
export async function stripe(path, params = {}, method = "POST") {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) body.append(k, String(v));
  const r = await fetch("https://api.stripe.com" + path + (method === "GET" && [...body].length ? "?" + body : ""), {
    method,
    headers: {
      authorization: "Bearer " + env("STRIPE_SECRET_KEY"),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: method === "GET" ? undefined : body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "Stripe error " + r.status);
  return j;
}

export async function getProfile(userId) {
  if (userId === "demo") return null;
  const r = await sb(`/rest/v1/profiles?user_id=eq.${userId}&select=*`);
  if (!r.ok) return null;
  const rows = await r.json().catch(() => []);
  return rows && rows[0] ? rows[0] : null;
}
