import { createHmac } from "node:crypto";
import { chatbotOrigin } from "../../../lib/chatbotOrigin.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY = 32768;
const clients = new Map();
let windowStart = 0;
let totalRequests = 0;

function failure(message, status, headers = {}) {
  return Response.json(
    { message },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

async function readPayload(request, signal) {
  // # Count actual streamed bytes, rather than trusting Content-Length. The
  // # same abort deadline covers slow uploads, upstream headers, and output.
  if (!request.body) throw new Error("Invalid request");
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  let timedOut = false;
  const cancel = () => reader.cancel().catch(() => {});
  const timer = setTimeout(() => {
    timedOut = true;
    cancel();
  }, 10000);
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) throw new Error("Request too large");
      chunks.push(value);
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (timedOut || signal.aborted) throw new Error("Upload timed out");
  const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const message =
    typeof payload.message === "string" ? payload.message.trim() : "";
  const history = payload.history ?? [];
  if (
    !message ||
    message.length > 2000 ||
    !Array.isArray(history) ||
    history.length > 12 ||
    history.some(
      (item) =>
        !item ||
        !["user", "assistant"].includes(item.role) ||
        typeof item.content !== "string" ||
        !item.content.trim() ||
        item.content.length > 4000,
    ) ||
    history.reduce((size, item) => size + item.content.length, 0) > 12000
  )
    throw new Error("Invalid request");
  // # Allow only the documented fields; never forward browser headers, tokens,
  // # model names, system instructions, URLs, or arbitrary provider options.
  return {
    message,
    history: history.map(({ role, content }) => ({
      role,
      content: content.trim(),
    })),
  };
}

function admit(client) {
  // # Worker-local quotas are a backstop, not a distributed billing control.
  // # Map size is bounded by the global request cap and reset every minute.
  const now = Math.floor(Date.now() / 60000);
  if (now !== windowStart) {
    clients.clear();
    totalRequests = 0;
    windowStart = now;
  }
  const count = clients.get(client) ?? 0;
  if (count >= 15 || totalRequests >= 120) return false;
  clients.set(client, count + 1);
  totalRequests += 1;
  return true;
}

export async function POST(request) {
  // # Require a same-origin browser request. This prevents cross-site spending;
  // # it is not visitor authentication, so service-side quotas still apply.
  let expectedOrigin;
  try {
    // # Also enforce this at request time for serverless deployments that do
    // # not invoke `next start`. Configuration details stay in server logs.
    expectedOrigin = chatbotOrigin(request.url);
  } catch (error) {
    console.error("[chatbot]", error.message);
    return failure("Chat is temporarily unavailable.", 503);
  }
  if (
    request.headers.get("origin") !== expectedOrigin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    return failure("This request is not allowed.", 403);
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  ) {
    return failure("Please send a valid message.", 415);
  }

  const serviceKey = process.env.CHATBOT_SERVICE_API_KEY?.trim();
  const backendUrl = process.env.CHATBOT_BACKEND_URL?.trim();
  if (!backendUrl || !serviceKey || serviceKey.length < 32) {
    return failure(
      "Chat is temporarily unavailable. Please try again later.",
      503,
    );
  }

  // # Trust an IP header only when deployment explicitly identifies one that
  // # its reverse proxy overwrites. Never trust visitor-supplied X-Forwarded-For
  // # by default. Unconfigured deployments use a conservative shared bucket.
  const ipHeader = process.env.CHATBOT_TRUSTED_IP_HEADER?.trim();
  const identity = ipHeader
    ? request.headers.get(ipHeader) || "shared"
    : "shared";
  const client = createHmac("sha256", serviceKey)
    .update(identity.slice(0, 256))
    .digest("hex");
  if (!admit(client))
    return failure("Too many messages. Please try again in a minute.", 429, {
      "Retry-After": "60",
    });

  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener("abort", abort, { once: true });
  if (request.signal.aborted) abort();
  const timeout = setTimeout(abort, 55000);
  const cleanup = () => {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abort);
  };
  let upstream;
  try {
    let payload;
    try {
      payload = await readPayload(request, controller.signal);
    } catch {
      cleanup();
      return failure("Please send a shorter, valid message.", 400);
    }
    // # The target is server configuration only. Disable redirects so a service
    // # redirect cannot forward the shared credential to another host.
    const target = new URL(backendUrl);
    if (
      !["https:", "http:"].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.search ||
      target.hash ||
      (target.protocol === "http:" &&
        !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
    ) {
      cleanup();
      return failure("Chat is temporarily unavailable.", 503);
    }
    target.pathname = `${target.pathname.replace(/\/$/, "")}/chat/stream`;
    upstream = await fetch(target, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Chatbot-Key": serviceKey,
        "X-Chat-Client": client,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (
      !upstream.ok ||
      !upstream.body ||
      !upstream.headers.get("content-type")?.includes("application/x-ndjson")
    ) {
      await upstream.body?.cancel();
      cleanup();
      return upstream.status === 429
        ? failure("Chat is busy. Please try again in a minute.", 429, {
            "Retry-After": "60",
          })
        : failure("Chat is temporarily unavailable. Please try again.", 503);
    }
  } catch {
    cleanup();
    return failure("Chat could not connect. Please try again.", 503);
  }

  // # Forward chunks as they arrive, with backpressure. Keep the abort deadline
  // # alive through the entire response and propagate browser cancellation.
  const reader = upstream.body.getReader();
  let transferred = 0;
  return new Response(
    new ReadableStream({
      async pull(stream) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            cleanup();
            reader.releaseLock();
            stream.close();
            return;
          }
          transferred += value.byteLength;
          if (transferred > 131072) throw new Error("Stream exceeded budget");
          stream.enqueue(value);
        } catch {
          abort();
          cleanup();
          await reader.cancel().catch(() => {});
          stream.error(new Error("Chat connection interrupted."));
        }
      },
      async cancel() {
        abort();
        cleanup();
        await reader.cancel().catch(() => {});
      },
    }),
    {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
