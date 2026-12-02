import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const COOKIE =
  process.env.NODE_ENV === "production"
    ? "__Host-partner_session"
    : "partner_session";
const OPERATIONS = {
  login: ["POST"],
  register: ["POST"],
  logout: ["POST"],
  me: ["GET"],
  coupons: ["POST"],
  "coupons/validate": ["POST"],
  commissions: ["GET"],
  "payout-settings": ["PUT"],
  payouts: ["GET"],
  "payouts/request": ["POST"],
};

function result(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function clearSession(response) {
  response.cookies.set(COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

async function readInput(request) {
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("content-type") || "",
    )
  )
    throw { status: 415, detail: "Send a JSON request." };
  const reader = request.body?.getReader();
  if (!reader) throw { status: 400, detail: "A request body is required." };
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject({ status: 408, detail: "Request upload timed out." }),
      8000,
    );
  });
  try {
    let length = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      length += value.byteLength;
      if (length > 16384)
        throw { status: 413, detail: "Request is too large." };
      chunks.push(Buffer.from(value));
    }
    const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!input || Array.isArray(input) || typeof input !== "object")
      throw new Error();
    return JSON.stringify(input);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error?.status
      ? error
      : { status: 400, detail: "Invalid request JSON." };
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function partnerProxy(request, segments) {
  const path = segments.join("/");
  const deleteCode =
    segments.length === 2 &&
    segments[0] === "coupons" &&
    /^[A-Za-z0-9_-]{3,30}$/.test(segments[1]) &&
    segments[1] !== "validate";
  if (!(
    OPERATIONS[path]?.includes(request.method) ||
    (deleteCode && request.method === "DELETE")
  ))
    return result({ detail: "Partner operation not found." }, 404);
  const isAuth = path === "login" || path === "register";
  const isLogout = path === "logout";
  try {
    // # Mutations require the canonical browser origin, including login and logout.
    // # Cookies are never replaced by a browser-supplied Bearer token or partner ID.
    if (request.method !== "GET") {
      const expected =
        process.env.APP_ORIGIN ||
        (process.env.NODE_ENV !== "production"
          ? new URL(request.url).origin
          : null);
      if (
        !expected ||
        request.headers.get("origin") !== expected ||
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        return result({ detail: "Request origin is not allowed." }, 403);
    }
    const token = (await cookies()).get(COOKIE)?.value;
    if (!isAuth && !token)
      return clearSession(
        result({ detail: "Please sign in to the Partner Portal." }, 401),
      );
    const base = new URL(process.env.FASTAPI_INTERNAL_URL || "");
    if (
      !["http:", "https:"].includes(base.protocol) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    )
      throw new Error();
    const url = new URL(
      `${base.href.replace(/\/$/, "")}/partners/${segments.map(encodeURIComponent).join("/")}`,
    );
    if (path === "commissions" || path === "payouts") {
      const query = new URL(request.url).searchParams;
      for (const name of [
        "page",
        "limit",
        ...(path === "commissions" ? ["couponCode"] : []),
      ]) {
        if (query.has(name)) url.searchParams.set(name, query.get(name));
      }
    }
    const body = ["POST", "PUT"].includes(request.method)
      ? await readInput(request)
      : undefined;
    const upstream = await fetch(url, {
      method: request.method,
      headers: {
        ...(isAuth ? {} : { Authorization: `Bearer ${token}` }),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(35000),
    });
    const data = await upstream.json();
    if (!upstream.ok) {
      // # FastAPI validation includes submitted values; never forward input/context,
      // # particularly passwords and bank details, as part of a validation error.
      const detail =
        typeof data.detail === "string"
          ? data.detail
          : Array.isArray(data.detail)
            ? data.detail
                .slice(0, 5)
                .map(
                  (item) =>
                    `${item.loc?.at(-1) || "Request"}: ${item.msg || "Invalid value"}`,
                )
                .join(" ")
            : "Partner request could not be completed.";
      const response = result({ detail }, upstream.status);
      if (upstream.status === 429) response.headers.set("Retry-After", "600");
      return isLogout || (!isAuth && upstream.status === 401)
        ? clearSession(response)
        : response;
    }
    if (isAuth) {
      const expiresAt = Number(data.expiresAt);
      if (
        typeof data.token !== "string" ||
        data.token.length > 8192 ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= Date.now() / 1000 ||
        !data.partner?.partnerId
      )
        throw new Error();
      // # Only the internal response contains the token. The browser gets profile data
      // # plus a host-only HttpOnly cookie, independent of normal product/admin sessions.
      const response = result({ partner: data.partner }, upstream.status);
      response.cookies.set(COOKIE, data.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: Math.min(604800, Math.floor(expiresAt - Date.now() / 1000)),
      });
      return response;
    }
    const response = result(data, upstream.status);
    return isLogout ? clearSession(response) : response;
  } catch (error) {
    const response = result(
      {
        detail:
          error?.detail ||
          "Partner Portal is temporarily unavailable. Refresh before retrying a change.",
      },
      error?.status || 503,
    );
    // # Local logout still clears this browser session if server-side revocation fails.
    // # The non-2xx result lets the UI explain that remote revocation was unconfirmed.
    return isLogout ? clearSession(response) : response;
  }
}
