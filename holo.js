// Holo's brain. The browser sends the conversation and the list of things Holo can do in the app;
// this function checks the driver is signed in, subscribed and under their daily limit, then asks Claude.
// The Anthropic key never leaves the server.
import { env, J, fail, guard } from "../lib/common.js";

const MODELS = () => ({
  quick: env("HOLO_MODEL_QUICK", "claude-haiku-5-5"),
  default: env("HOLO_MODEL", "claude-sonnet-5-5"),
});

const BLOCKS = new Set(["text", "image", "tool_use", "tool_result"]);

function cleanMessages(msgs) {
  if (!Array.isArray(msgs) || msgs.length === 0 || msgs.length > 40) return null;
  const out = [];
  for (const m of msgs) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
    if (typeof m.content === "string") {
      if (m.content.length > 20000) return null;
      out.push({ role: m.role, content: m.content });
    } else if (Array.isArray(m.content) && m.content.length <= 12 && m.content.every((b) => b && BLOCKS.has(b.type))) {
      out.push({ role: m.role, content: m.content });
    } else return null;
  }
  return out;
}

function cleanTools(tools) {
  if (!Array.isArray(tools)) return undefined;
  const t = tools.slice(0, 14).filter((x) => x && typeof x.name === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(x.name)).map((x) => ({
    name: x.name,
    description: String(x.description || "").slice(0, 800),
    input_schema: x.input_schema && typeof x.input_schema === "object" ? x.input_schema : { type: "object", properties: {} },
  }));
  return t.length ? t : undefined;
}

export async function POST(request) {
  const g = await guard(request, { ai: 1 });
  if (g.res) return g.res;

  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "bad_request", "Invalid JSON.");
  }
  const messages = cleanMessages(body.messages);
  if (!messages) return fail(400, "bad_request", "Invalid messages.");
  const tier = body.tier === "default" ? "default" : "quick";
  const system = typeof body.system === "string" ? body.system.slice(0, 12000) : undefined;
  const maxTokens = Math.max(64, Math.min(Number(body.max_tokens) || (tier === "default" ? 1400 : 500), 1600));

  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env("ANTHROPIC_API_KEY"),
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODELS()[tier],
        max_tokens: maxTokens,
        system,
        messages,
        tools: cleanTools(body.tools),
      }),
    });
  } catch {
    return fail(502, "upstream_error", "Couldn't reach Claude.");
  }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) {
    if (r.status === 429) return fail(429, "rate_limited", "Busy right now. Try again in a moment.");
    return fail(502, "upstream_error", "Claude had a problem. Try again.");
  }
  return J({ content: j.content, stop_reason: j.stop_reason });
}
