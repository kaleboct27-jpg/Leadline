// Run with: node --test   (no packages needed). Every outside service is simulated.
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.SUPABASE_URL = "https://sb.test";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.ANTHROPIC_API_KEY = "ak";
process.env.ELEVENLABS_API_KEY = "ek";
process.env.STRIPE_SECRET_KEY = "sk";
process.env.STRIPE_PRICE_ID = "price_1";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
process.env.APP_URL = "https://app.test";
process.env.TRIAL_DAYS = "7";

// ---- simulated world ----
const W = { users: { tokA: { id: "u-a", email: "a@x.com" }, tokB: { id: "u-b", email: "b@x.com" }, tokF: { id: "u-f", email: "free@x.com" } }, profiles: {}, usageOk: true, calls: [], rpc: [], deleted: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  W.calls.push({ url, method: init.method || "GET", headers: h, body: init.body });
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
  if (url === "https://sb.test/auth/v1/user") {
    const t = (h.authorization || "").replace("Bearer ", "");
    return W.users[t] ? json(W.users[t]) : json({ msg: "bad" }, 401);
  }
  if (url.startsWith("https://sb.test/rest/v1/profiles") && (init.method || "GET") === "GET") {
    const m = url.match(/user_id=eq\.([^&]+)/), c = url.match(/stripe_customer_id=eq\.([^&]+)/);
    const rows = Object.values(W.profiles).filter((p) => (m ? p.user_id === m[1] : c ? p.stripe_customer_id === decodeURIComponent(c[1]) : true));
    return json(rows);
  }
  if (url.startsWith("https://sb.test/rest/v1/profiles") && init.method === "POST") {
    const b = JSON.parse(init.body); W.profiles[b.user_id] = { ...(W.profiles[b.user_id] || {}), ...b }; return new Response(null, { status: 201 });
  }
  if (url.startsWith("https://sb.test/rest/v1/rpc/bump_usage")) { W.rpc.push(JSON.parse(init.body)); return json(W.usageOk); }
  if (url.startsWith("https://sb.test/rest/v1/") && init.method === "DELETE") { W.deleted.push(url); return new Response(null, { status: 204 }); }
  if (url.startsWith("https://sb.test/auth/v1/admin/users/") && init.method === "DELETE") { W.deleted.push(url); return new Response(null, { status: 200 }); }
  if (url === "https://api.anthropic.com/v1/messages") return json({ content: [{ type: "text", text: "Sure thing." }], stop_reason: "end_turn" });
  if (url.startsWith("https://api.elevenlabs.io/v1/text-to-speech/")) return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });
  if (url === "https://api.stripe.com/v1/customers") return json({ id: "cus_1" });
  if (url === "https://api.stripe.com/v1/checkout/sessions") return json({ url: "https://checkout.stripe.test/s1" });
  if (url === "https://api.stripe.com/v1/billing_portal/sessions") return json({ url: "https://portal.stripe.test/p1" });
  if (url.startsWith("https://api.stripe.com/v1/subscriptions?")) return json({ data: [{ id: "sub_1", status: "active" }] });
  if (url.startsWith("https://api.stripe.com/v1/subscriptions/")) return json({ id: "sub_1", status: "canceled" });
  throw new Error("unmocked " + url);
};
const reset = () => { W.calls = []; W.rpc = []; W.deleted = []; W.usageOk = true; W.profiles = { "u-a": { user_id: "u-a", status: "active", current_period_end: new Date(Date.now() + 864e5).toISOString(), stripe_customer_id: "cus_a" } }; };
const req = (path, { method = "POST", token, body, raw, headers = {} } = {}) =>
  new Request("https://app.test" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
const msg = [{ role: "user", content: "hi" }];

const holo = await import("../api/holo.js");
const tts = await import("../api/tts.js");
const me = await import("../api/me.js");
const checkout = await import("../api/checkout.js");
const portal = await import("../api/portal.js");
const hook = await import("../api/stripe-webhook.js");
const del = await import("../api/delete-account.js");
const cfg = await import("../api/config.js");

test("config exposes only public values", async () => {
  const j = await (await cfg.GET()).json();
  assert.equal(j.supabaseUrl, "https://sb.test"); assert.equal(j.supabaseAnonKey, "anon");
  assert.ok(!JSON.stringify(j).includes("service") && !JSON.stringify(j).includes("ak"));
});

test("holo: signed out is 401, never reaches Claude", async () => {
  reset(); const r = await holo.POST(req("/api/holo", { body: { messages: msg } }));
  assert.equal(r.status, 401); assert.ok(!W.calls.some((c) => c.url.includes("anthropic")));
});
test("holo: bad token is 401", async () => { reset(); assert.equal((await holo.POST(req("/api/holo", { token: "nope", body: { messages: msg } }))).status, 401); });
test("holo: signed in but not subscribed is 402 and costs nothing", async () => {
  reset(); const r = await holo.POST(req("/api/holo", { token: "tokB", body: { messages: msg } }));
  assert.equal(r.status, 402); assert.equal((await r.json()).error.code, "subscription_required");
  assert.ok(!W.calls.some((c) => c.url.includes("anthropic"))); assert.equal(W.rpc.length, 0);
});
test("holo: canceled / past_due is blocked", async () => {
  reset(); for (const st of ["canceled", "past_due", "incomplete"]) { W.profiles["u-a"].status = st; assert.equal((await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg } }))).status, 402, st); }
});
test("holo: trialing works", async () => { reset(); W.profiles["u-a"].status = "trialing"; assert.equal((await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg } }))).status, 200); });
test("holo: expired period beyond grace is blocked", async () => { reset(); W.profiles["u-a"].current_period_end = new Date(Date.now() - 10 * 864e5).toISOString(); assert.equal((await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg } }))).status, 402); });
test("holo: free-pass email works without a subscription", async () => {
  reset(); process.env.FREE_EMAILS = "Free@X.com, other@x.com";
  assert.equal((await holo.POST(req("/api/holo", { token: "tokF", body: { messages: msg } }))).status, 200); delete process.env.FREE_EMAILS;
});
test("holo: subscribed call goes to Claude with the right model, key and tools; counts usage", async () => {
  reset();
  const r = await holo.POST(req("/api/holo", { token: "tokA", body: { system: "You are Holo", messages: msg, tier: "quick", tools: [{ name: "show_loads", description: "d", input_schema: { type: "object", properties: {} } }, { name: "bad name!", description: "x" }] } }));
  assert.equal(r.status, 200); assert.equal((await r.json()).content[0].text, "Sure thing.");
  const c = W.calls.find((x) => x.url.includes("anthropic")); const b = JSON.parse(c.body);
  assert.equal(c.headers["x-api-key"], "ak"); assert.equal(b.model, "claude-haiku-5-5"); assert.equal(b.system, "You are Holo");
  assert.equal(b.tools.length, 1); assert.equal(b.tools[0].name, "show_loads");
  assert.deepEqual([W.rpc[0].p_user, W.rpc[0].p_ai, W.rpc[0].p_tts], ["u-a", 1, 0]);
});
test("holo: default tier uses the vision model", async () => {
  reset(); await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg, tier: "default" } }));
  assert.equal(JSON.parse(W.calls.find((x) => x.url.includes("anthropic")).body).model, "claude-sonnet-5-5");
});
test("holo: over the daily limit is 429 and Claude is not called", async () => {
  reset(); W.usageOk = false; const r = await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg } }));
  assert.equal(r.status, 429); assert.equal((await r.json()).error.code, "daily_limit"); assert.ok(!W.calls.some((c) => c.url.includes("anthropic")));
});
test("holo: rejects malformed input and caps max_tokens", async () => {
  reset();
  assert.equal((await holo.POST(req("/api/holo", { token: "tokA", body: { messages: [] } }))).status, 400);
  assert.equal((await holo.POST(req("/api/holo", { token: "tokA", body: { messages: [{ role: "system", content: "x" }] } }))).status, 400);
  assert.equal((await holo.POST(req("/api/holo", { token: "tokA", raw: "{bad" }))).status, 400);
  reset(); await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg, max_tokens: 999999 } }));
  assert.ok(JSON.parse(W.calls.find((x) => x.url.includes("anthropic")).body).max_tokens <= 1600);
});

test("tts: needs sign-in and subscription", async () => {
  reset(); assert.equal((await tts.POST(req("/api/tts", { body: { text: "hi" } }))).status, 401);
  assert.equal((await tts.POST(req("/api/tts", { token: "tokB", body: { text: "hi" } }))).status, 402);
});
test("tts: validates text before spending", async () => {
  reset(); assert.equal((await tts.POST(req("/api/tts", { token: "tokA", body: { text: "  " } }))).status, 400);
  assert.equal((await tts.POST(req("/api/tts", { token: "tokA", body: { text: "x".repeat(301) } }))).status, 400); assert.equal(W.rpc.length, 0);
});
test("tts: subscribed gets Sia audio and characters are counted", async () => {
  reset(); const r = await tts.POST(req("/api/tts", { token: "tokA", body: { text: "Hey, it's Holo." } }));
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "audio/mpeg"); assert.equal((await r.arrayBuffer()).byteLength, 3);
  const c = W.calls.find((x) => x.url.includes("elevenlabs")); assert.ok(c.url.includes("CUvmi6RSy4BQr6vnMyEw")); assert.equal(c.headers["xi-api-key"], "ek");
  assert.equal(JSON.parse(c.body).model_id, "eleven_flash_v2_5"); assert.equal(W.rpc[0].p_tts, "Hey, it's Holo.".length);
});
test("tts: over the limit is 429 without calling ElevenLabs", async () => {
  reset(); W.usageOk = false; assert.equal((await tts.POST(req("/api/tts", { token: "tokA", body: { text: "hi" } }))).status, 429); assert.ok(!W.calls.some((c) => c.url.includes("elevenlabs")));
});

test("me: reports subscription state for subscribed and unsubscribed users", async () => {
  reset(); let j = await (await me.GET(req("/api/me", { method: "GET", token: "tokA" }))).json(); assert.equal(j.subscribed, true); assert.equal(j.canManage, true);
  j = await (await me.GET(req("/api/me", { method: "GET", token: "tokB" }))).json(); assert.equal(j.subscribed, false); assert.equal(j.status, "none");
  assert.equal((await me.GET(req("/api/me", { method: "GET" }))).status, 401);
});

test("checkout: new customer gets a Stripe customer, a trial, and the user id attached", async () => {
  reset(); const r = await checkout.POST(req("/api/checkout", { token: "tokB" }));
  assert.equal((await r.json()).url, "https://checkout.stripe.test/s1");
  const c = W.calls.find((x) => x.url.endsWith("/checkout/sessions")); const p = new URLSearchParams(c.body);
  assert.equal(p.get("mode"), "subscription"); assert.equal(p.get("customer"), "cus_1"); assert.equal(p.get("client_reference_id"), "u-b");
  assert.equal(p.get("line_items[0][price]"), "price_1"); assert.equal(p.get("subscription_data[trial_period_days]"), "7"); assert.equal(p.get("subscription_data[metadata][user_id]"), "u-b");
  assert.equal(p.get("success_url"), "https://app.test/app?billing=success"); assert.equal(W.profiles["u-b"].stripe_customer_id, "cus_1");
});
test("checkout: returning customer is not given a second trial", async () => {
  reset(); W.profiles["u-b"] = { user_id: "u-b", stripe_customer_id: "cus_b", status: "canceled" };
  await checkout.POST(req("/api/checkout", { token: "tokB" })); const p = new URLSearchParams(W.calls.find((x) => x.url.endsWith("/checkout/sessions")).body);
  assert.equal(p.get("subscription_data[trial_period_days]"), null); assert.equal(p.get("customer"), "cus_b");
});
test("checkout: signed out is 401", async () => { reset(); assert.equal((await checkout.POST(req("/api/checkout"))).status, 401); });
test("portal: only for people who have a billing account", async () => {
  reset(); assert.equal((await portal.POST(req("/api/portal", { token: "tokB" }))).status, 404);
  assert.equal((await (await portal.POST(req("/api/portal", { token: "tokA" }))).json()).url, "https://portal.stripe.test/p1");
});

const sign = (raw, t = Math.floor(Date.now() / 1000), secret = "whsec_test") => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
const ev = (type, obj) => JSON.stringify({ type, data: { object: obj } });
test("webhook: rejects bad, missing, wrong-secret and stale signatures", async () => {
  reset(); const raw = ev("customer.subscription.updated", { id: "s", customer: "cus_a", status: "active" });
  for (const h of [undefined, "t=1,v1=abc", sign(raw, undefined, "other"), sign(raw, Math.floor(Date.now() / 1000) - 4000)]) {
    assert.equal((await hook.POST(req("/api/stripe-webhook", { raw, headers: h ? { "stripe-signature": h } : {} }))).status, 400);
  }
  assert.ok(!W.calls.some((c) => c.url.includes("/profiles") && c.method === "POST"));
});
test("webhook: tampered body is rejected", async () => {
  reset(); const raw = ev("customer.subscription.updated", { id: "s", customer: "cus_a", status: "active" });
  assert.equal((await hook.POST(req("/api/stripe-webhook", { raw: raw.replace("active", "trialing"), headers: { "stripe-signature": sign(raw) } }))).status, 400);
});
test("webhook: subscription created/updated activates the right user", async () => {
  reset(); const end = Math.floor(Date.now() / 1000) + 2592000;
  const raw = ev("customer.subscription.created", { id: "sub_9", customer: "cus_b", status: "trialing", current_period_end: end, metadata: { user_id: "u-b" } });
  const r = await hook.POST(req("/api/stripe-webhook", { raw, headers: { "stripe-signature": sign(raw) } })); assert.equal(r.status, 200);
  assert.equal(W.profiles["u-b"].status, "trialing"); assert.equal(W.profiles["u-b"].stripe_subscription_id, "sub_9"); assert.equal(new Date(W.profiles["u-b"].current_period_end).getTime(), end * 1000);
  assert.equal((await me.GET(req("/api/me", { method: "GET", token: "tokB" })).then((x) => x.json())).subscribed, true);
});
test("webhook: finds the user by customer id and reads newer-API period end", async () => {
  reset(); const end = Math.floor(Date.now() / 1000) + 99999;
  const raw = ev("customer.subscription.updated", { id: "sub_a", customer: "cus_a", status: "past_due", items: { data: [{ current_period_end: end }] } });
  await hook.POST(req("/api/stripe-webhook", { raw, headers: { "stripe-signature": sign(raw) } }));
  assert.equal(W.profiles["u-a"].status, "past_due"); assert.equal(new Date(W.profiles["u-a"].current_period_end).getTime(), end * 1000);
  assert.equal((await holo.POST(req("/api/holo", { token: "tokA", body: { messages: msg } }))).status, 402);
});
test("webhook: cancellation revokes access", async () => {
  reset(); const raw = ev("customer.subscription.deleted", { id: "sub_a", customer: "cus_a", status: "canceled" });
  await hook.POST(req("/api/stripe-webhook", { raw, headers: { "stripe-signature": sign(raw) } }));
  assert.equal(W.profiles["u-a"].status, "canceled"); assert.equal((await tts.POST(req("/api/tts", { token: "tokA", body: { text: "hi" } }))).status, 402);
});
test("webhook: checkout.session.completed links the customer to the user", async () => {
  reset(); const raw = ev("checkout.session.completed", { client_reference_id: "u-b", customer: "cus_new" });
  await hook.POST(req("/api/stripe-webhook", { raw, headers: { "stripe-signature": sign(raw) } })); assert.equal(W.profiles["u-b"].stripe_customer_id, "cus_new");
});

test("delete account: cancels billing first, then wipes data and the login", async () => {
  reset(); const r = await del.POST(req("/api/delete-account", { token: "tokA" })); assert.equal(r.status, 200);
  const order = W.calls.map((c) => c.method + " " + c.url.replace(/\?.*/, ""));
  const iCancel = order.findIndex((x) => x.startsWith("DELETE https://api.stripe.com/v1/subscriptions/sub_1")); const iAuth = order.findIndex((x) => x.includes("/auth/v1/admin/users/u-a"));
  assert.ok(iCancel >= 0 && iAuth > iCancel);
  for (const t of ["holo_memory", "usage", "profiles"]) assert.ok(W.deleted.some((u) => u.includes(`/rest/v1/${t}?user_id=eq.u-a`)), t);
});
test("delete account: signed out is 401 and deletes nothing", async () => { reset(); assert.equal((await del.POST(req("/api/delete-account"))).status, 401); assert.equal(W.deleted.length, 0); });

// ---------------- test mode (DEMO_PASSCODE) ----------------
const demoReq = (path, o = {}) => req(path, { ...o, headers: { "x-demo-passcode": "open-sesame-123", ...(o.headers || {}) } });
const sbCalls = () => W.calls.filter((c) => c.url.startsWith("https://sb.test"));
test("demo: with no passcode configured the header does nothing", async () => {
  reset(); delete process.env.DEMO_PASSCODE;
  assert.equal((await holo.POST(demoReq("/api/holo", { body: { messages: msg } }))).status, 401);
});
test("demo: wrong or missing passcode is 401 and never reaches Claude", async () => {
  reset(); process.env.DEMO_PASSCODE = "open-sesame-123";
  assert.equal((await holo.POST(req("/api/holo", { headers: { "x-demo-passcode": "nope" }, body: { messages: msg } }))).status, 401);
  assert.equal((await holo.POST(req("/api/holo", { headers: { "x-demo-passcode": "open-sesame-12" }, body: { messages: msg } }))).status, 401);
  assert.equal((await holo.POST(req("/api/holo", { body: { messages: msg } }))).status, 401);
  assert.ok(!W.calls.some((c) => c.url.includes("anthropic")));
});
test("demo: right passcode works for Claude and voice without touching Supabase", async () => {
  reset(); process.env.DEMO_PASSCODE = "open-sesame-123";
  assert.equal((await holo.POST(demoReq("/api/holo", { body: { messages: msg } }))).status, 200);
  assert.equal((await tts.POST(demoReq("/api/tts", { body: { text: "Hi there." } }))).status, 200);
  const j = await (await me.GET(demoReq("/api/me", { method: "GET" }))).json(); assert.equal(j.subscribed, true); assert.equal(j.status, "demo");
  assert.equal(sbCalls().length, 0);
});
test("demo: billing and delete are off", async () => {
  reset(); process.env.DEMO_PASSCODE = "open-sesame-123";
  for (const [m, path] of [[checkout, "/api/checkout"], [portal, "/api/portal"], [del, "/api/delete-account"]]) assert.equal((await m.POST(demoReq(path))).status, 400, path);
  assert.equal(W.calls.filter((c) => c.url.includes("stripe")).length, 0);
});
test("demo: daily limit still applies", async () => {
  reset(); process.env.DEMO_PASSCODE = "open-sesame-123"; process.env.TTS_DAILY_CHARS = "30";
  const a = await tts.POST(demoReq("/api/tts", { body: { text: "Twelve chars" } })); assert.equal(a.status, 200);
  const b = await tts.POST(demoReq("/api/tts", { body: { text: "Twelve chars" } })); assert.equal(b.status, 429);
  delete process.env.TTS_DAILY_CHARS; delete process.env.DEMO_PASSCODE;
});
test("demo: config tells the app test mode is on", async () => {
  process.env.DEMO_PASSCODE = "x"; assert.equal((await (await cfg.GET()).json()).demo, true); delete process.env.DEMO_PASSCODE;
  assert.equal((await (await cfg.GET()).json()).demo, false);
});

test("free beta: BETA_OPEN lets any signed-in driver use Holo without a subscription", async () => {
  reset();
  assert.equal((await tts.POST(req("/api/tts", { token: "tokB", body: { text: "hi" } }))).status, 402);
  process.env.BETA_OPEN = "1";
  try {
    const j = await (await me.GET(req("/api/me", { method: "GET", token: "tokB" }))).json();
    assert.equal(j.subscribed, true); assert.equal(j.status, "beta");
    assert.equal((await tts.POST(req("/api/tts", { token: "tokB", body: { text: "hi" } }))).status, 200);
    assert.equal((await tts.POST(req("/api/tts", { body: { text: "hi" } }))).status, 401); // still need to sign in
    assert.equal((await (await cfg.GET()).json()).beta, true);
  } finally { delete process.env.BETA_OPEN; }
});
