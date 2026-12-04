import { NextResponse } from "next/server";

const SECURE = process.env.NODE_ENV === "production";
const COOKIE = SECURE ? "__Host-simpleads_device" : "simpleads_device_dev";
const BACKEND_COOKIE = "__Host-simpleads_device";
const OPERATIONS = new Set([
  "google/signin/exchange",
  "verify-challenge",
  "devices/revoke",
]);

async function readBody(request) {
  // # Bound streamed uploads before buffering them; Content-Length can be absent
  // # or forged. A slow upload must not hold a proxy worker indefinitely.
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing request body");
  const chunks = [];
  let length = 0;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Upload timed out")), 10000);
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      length += value.byteLength;
      if (length > 8192) throw new Error("Request too large");
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks).toString("utf8");
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function POST(request, { params }) {
  const path = (await params).path.join("/");
  const reply = (body, status) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  if (!OPERATIONS.has(path))
    return reply({ detail: "Unknown operation." }, 404);

  // # Cookie-authenticated mutations require the configured application origin.
  // # No browser-provided destination, Cookie header or forwarding header is relayed.
  const origin =
    process.env.APP_ORIGIN || (!SECURE ? new URL(request.url).origin : null);
  if (
    !origin ||
    request.headers.get("origin") !== origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    return reply({ detail: "Request origin is not allowed." }, 403);
  }
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("content-type") || "",
    )
  ) {
    return reply({ detail: "Send a JSON request." }, 415);
  }

  try {
    // # Trust stays in a host-only HttpOnly cookie, never localStorage or JSON.
    const token = request.cookies.get(COOKIE)?.value;
    const headers = {
      "Content-Type": "application/json",
      "User-Agent": request.headers.get("user-agent") || "",
    };
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
      headers.Cookie = `${BACKEND_COOKIE}=${token}`;
    }
    if (path === "devices/revoke") {
      const authorization = request.headers.get("authorization");
      if (authorization) headers.Authorization = authorization;
    }
    let body;
    try {
      body = await readBody(request);
    } catch {
      return reply(
        { detail: "Request body is missing, too large or timed out." },
        400,
      );
    }
    const base =
      process.env.AUTH_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL;
    if (!base)
      return reply(
        { detail: "Authentication backend is not configured." },
        503,
      );
    const upstream = await fetch(`${base.replace(/\/$/, "")}/auth/${path}`, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(60000),
    });
    const response = reply(await upstream.json(), upstream.status);
    // # Relay only the known device credential; never forward arbitrary backend cookies.
    // # Development uses a distinct name because __Host- requires HTTPS and Secure.
    const cookie = upstream.headers.get("set-cookie") || "";
    const match = cookie.match(
      /(?:^|,\s*)__Host-simpleads_device=([A-Za-z0-9_-]{43});/,
    );
    const age = cookie.match(/Max-Age=(\d+)/i);
    if (upstream.ok && match && age)
      response.cookies.set(COOKIE, match[1], {
        httpOnly: true,
        secure: SECURE,
        sameSite: "strict",
        path: "/",
        maxAge: Math.min(Number(age[1]), 30 * 24 * 60 * 60),
      });
    if (upstream.ok && path === "devices/revoke")
      response.cookies.set(COOKIE, "", {
        httpOnly: true,
        secure: SECURE,
        sameSite: "strict",
        path: "/",
        maxAge: 0,
      });
    return response;
  } catch {
    return reply(
      { detail: "Authentication service unavailable. Please try again." },
      503,
    );
  }
}
