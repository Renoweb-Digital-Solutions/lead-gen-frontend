/**
 * # Same-origin billing facade for checkout, previews, downloads and status.
 * FastAPI owns live session, regional, catalog and account validation; the
 * private payment service owns pricing and financial writes. No payment-service
 * key enters Next.js. POST requests have one attempt because timeout can hide a
 * created purchase or consumed download allowance.
 */
import "server-only";
import { visitorIp } from "./billingRegion";

/** # Resolve a fixed private FastAPI destination; browser input never chooses it.
 * Payment-service credentials stay in FastAPI. The regional secret attests the
 * server-derived visitor IP; the forwarded JWT is checked live by FastAPI.
 */
function billingServerConfig() {
  const url = new URL(process.env.FASTAPI_INTERNAL_URL || "");
  const secret = process.env.BILLING_GEO_INTERNAL_SECRET || "";
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    secret.length < 32
  )
    throw new Error("Billing is not configured.");
  return { base: url.href.replace(/\/$/, ""), secret };
}

const REFERENCE = /^[A-Za-z0-9_-]{1,200}$/;
const PLAN = /^[A-Za-z0-9_-]{1,100}$/;

/** Return a small no-store message/code envelope without exposing upstream internals. */
function reject(status, detail, code) {
  return Response.json(
    { detail, ...(code ? { code } : {}) },
    {
      status,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

/** Bound JSON uploads to 8 KiB and eight seconds without trusting Content-Length. */
async function readInput(request) {
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = [];
  let size = 0;
  let timer;
  const deadline = new Promise((_, fail) => {
    timer = setTimeout(() => fail(new Error("Upload timed out.")), 8000);
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      size += value.byteLength;
      if (size > 8192) throw new Error("Checkout request is too large.");
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw Object.assign(new Error(error.message || "Invalid checkout JSON."), {
      status: size > 8192 ? 413 : 400,
    });
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

/**
 * Forward a route-selected fixed operation, never a browser-selected destination.
 * expectedTotal is only a reviewed-price guard in minor units: FastAPI must
 * calculate the authoritative amount independently before creating the purchase.
 */
export async function billingCheckoutProxy(
  request,
  operation = "billing",
  id = "",
) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ") || authorization.length > 8192)
    return reject(401, "Please sign in again.");
  try {
    const { base, secret } = billingServerConfig();
    const query = new URL(request.url).searchParams;
    const post = request.method === "POST";
    let path;
    let body;
    // # Preview and signed-link POSTs receive the same origin protection as a
    // purchase. A foreign page cannot use a customer's billing capability.
    if (post) {
      const origin = process.env.APP_ORIGIN;
      if (
        !origin ||
        request.headers.get("origin") !== origin ||
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        return reject(403, "Request origin is not allowed.");
      if (
        !/^application\/json(?:\s*;|$)/i.test(
          request.headers.get("content-type") || "",
        )
      )
        return reject(415, "Send JSON checkout settings.");
      const input = await readInput(request);
      if (!input || typeof input !== "object" || Array.isArray(input))
        return reject(422, "Invalid checkout settings.");
      if (["download-link", "invoice-link"].includes(operation)) {
        if (!REFERENCE.test(id) || Object.keys(input).length)
          return reject(422, "Invalid download reference.");
        // # Invoice links consume quota only after an explicit same-origin POST.
        path = `${operation === "invoice-link" ? "invoices" : "downloads"}/${encodeURIComponent(id)}/link`;
        body = {};
      } else {
        const purchase = operation === "billing";
        if (!purchase && operation !== "preview")
          return reject(405, "This operation is unavailable.");
        const allowed = [
          "planId",
          "couponCode",
          "addonBundleId",
          "gstin",
          ...(purchase
            ? ["phone", "companyName", "billingAddress", "expectedTotal"]
            : []),
        ];
        if (
          Object.keys(input).some((key) => !allowed.includes(key)) ||
          !PLAN.test(input.planId || "") ||
          (purchase && !/^[6-9][0-9]{9}$/.test(input.phone || ""))
        )
          return reject(422, "Choose a plan and enter valid checkout details.");
        for (const field of [
          "couponCode",
          "addonBundleId",
          "gstin",
          "companyName",
          "billingAddress",
        ]) {
          if (
            input[field] !== undefined &&
            (typeof input[field] !== "string" ||
              input[field].length > (field === "billingAddress" ? 1000 : 200))
          )
            return reject(422, "Checkout details are invalid or too long.");
        }
        if (
          input.expectedTotal !== undefined &&
          (!Number.isSafeInteger(input.expectedTotal) ||
            input.expectedTotal <= 0)
        )
          return reject(422, "Refresh your checkout total.");
        path = purchase ? "checkout" : "checkout-preview";
        body = { ...input, visitor_ip: visitorIp(request) };
      }
    } else if (operation === "context") {
      const planId = query.get("planId");
      if (!PLAN.test(planId || "")) return reject(422, "Choose a valid plan.");
      path = `checkout-context?${new URLSearchParams({ planId, visitor_ip: visitorIp(request) })}`;
    } else if (operation === "downloads") {
      path = "downloads";
    } else if (operation === "billing" && query.get("action") === "status") {
      const kind = query.get("kind"),
        reference = query.get("id");
      if (
        !["orders", "subscriptions"].includes(kind) ||
        !REFERENCE.test(reference || "")
      )
        return reject(422, "Invalid payment reference.");
      path = `status?${new URLSearchParams({ kind, id: reference })}`;
    } else if (operation === "billing") {
      path = `plans?${new URLSearchParams({ visitor_ip: visitorIp(request) })}`;
    } else return reject(422, "Choose a billing operation.");
    const response = await fetch(`${base}/billing/${path}`, {
      method: post ? "POST" : "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(55000),
      headers: {
        Authorization: authorization,
        "x-billing-geo-secret": secret,
        ...(post ? { "Content-Type": "application/json" } : {}),
      },
      ...(post ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) {
      // # Known FastAPI failures use detail:{code,message}; validation arrays and
      // internal errors intentionally fall back to a safe customer-facing string.
      const detail =
        typeof data.detail === "string"
          ? data.detail
          : typeof data.detail?.message === "string"
            ? data.detail.message
            : "Checkout could not be completed. Check your plan and account details.";
      const code =
        typeof data.code === "string" ? data.code : data.detail?.code;
      return reject(
        response.status,
        detail,
        typeof code === "string" ? code : undefined,
      );
    }
    return Response.json(data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return reject(
      error.status || 503,
      error.status
        ? error.message
        : "Checkout is temporarily unavailable. Review your billing activity before retrying a payment.",
    );
  }
}
