// Holo's voice. Turns a short reply into speech with ElevenLabs (Sia by default) and streams the MP3
// back to the app. The ElevenLabs key never leaves the server.
import { env, fail, guard } from "../lib/common.js";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "bad_request", "Invalid JSON.");
  }
  const text = String((body && body.text) || "").replace(/\s+/g, " ").trim();
  if (!text) return fail(400, "bad_request", "No text.");
  if (text.length > 300) return fail(400, "too_long", "That's too long to speak.");

  const g = await guard(request, { tts: text.length });
  if (g.res) return g.res;

  const voice = env("ELEVEN_VOICE_ID", "CUvmi6RSy4BQr6vnMyEw"); // Sia
  let r;
  try {
    r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": env("ELEVENLABS_API_KEY"), "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: env("ELEVEN_MODEL", "eleven_flash_v2_5"),
        voice_settings: { stability: 0.55, similarity_boost: 0.75, style: 0.1, use_speaker_boost: true },
      }),
    });
  } catch {
    return fail(502, "tts_failed", "Couldn't reach the voice service.");
  }
  if (!r.ok) return fail(502, "tts_failed", "The voice service had a problem.");
  return new Response(r.body, { status: 200, headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
}
