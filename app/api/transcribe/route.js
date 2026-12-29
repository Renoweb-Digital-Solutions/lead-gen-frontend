export const runtime = "nodejs";
export const maxDuration = 60;

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODEL = "gemini-transcribe-1";
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const REQUESTS_PER_MINUTE = 10;

// # Browser recording type -> the name Gemini documents for the same container.
const AUDIO_TYPES = {
  "audio/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/mp4": "audio/m4a",
};

// # Product terms a general speech model would otherwise misspell.
const VOCABULARY = [
  "SimpLeads",
  "Renoweb",
  "Google Maps Pipeline",
  "B2B Leads Pipeline",
  "Instagram Pipeline",
  "YouTube Pipeline",
  "CSV",
  "Cashfree",
];

// # Worker-local quota: a backstop against runaway spend, not billing control.
const usage = new Map();
let usageWindow = 0;

function admit(username) {
  const now = Math.floor(Date.now() / 60000);
  if (now !== usageWindow) {
    usage.clear();
    usageWindow = now;
  }
  const count = usage.get(username) ?? 0;
  if (count >= REQUESTS_PER_MINUTE) return false;
  usage.set(username, count + 1);
  return true;
}

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const unavailable = () =>
  reply({ message: "Voice input is unavailable right now. Please type instead." }, 503);

// # Only the session check touches the backend; audio goes straight to Gemini.
async function verifySession(authorization) {
  const base = process.env.FASTAPI_INTERNAL_URL?.trim() || process.env.NEXT_PUBLIC_API_URL;
  const res = await fetch(`${base.replace(/\/$/, "")}/auth/me`, {
    headers: { Authorization: authorization },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Session check returned ${res.status}`);
  return (await res.json()).username;
}

// # Count streamed bytes instead of trusting Content-Length. Null = too large.
async function readAudio(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_AUDIO_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function POST(request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error("[transcribe] GEMINI_API_KEY is not set");
    return unavailable();
  }

  const expired = () => reply({ message: "Please sign in again to use voice input." }, 401);
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return expired();

  const mimeType = AUDIO_TYPES[request.headers.get("content-type")?.split(";")[0].trim()];
  if (!mimeType) return reply({ message: "This recording format is not supported." }, 415);

  try {
    const username = await verifySession(authorization);
    if (!username) return expired();
    if (!admit(username)) {
      return reply({ message: "Too many recordings. Please try again in a minute." }, 429);
    }

    const audio = await readAudio(request);
    if (!audio) return reply({ message: "That recording is too long. Please keep it shorter." }, 413);
    if (!audio.length) return reply({ message: "The recording was empty. Please try again." }, 400);

    const res = await fetch(GEMINI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model: MODEL,
        store: false,
        input: [{ type: "audio", data: audio.toString("base64"), mime_type: mimeType }],
        // # No language is set, so Gemini detects it, including mixed speech.
        generation_config: { transcription_config: { custom_vocabulary: VOCABULARY } },
      }),
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
    });
    if (!res.ok) throw new Error(`Gemini returned ${res.status}`);

    const result = await res.json();
    if (result.status !== "completed") throw new Error(`Gemini status ${result.status}`);
    // # Silence comes back as a completed result without any steps.
    const text = (result.steps ?? [])
      .filter((step) => step.type === "model_output")
      .flatMap((step) => step.content ?? [])
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join(" ")
      .trim();
    return reply({ text });
  } catch (error) {
    if (!request.signal.aborted) console.error("[transcribe]", error.message);
    return unavailable();
  }
}
