import "server-only";

// # This adapter calls FastAPI only. Payment credentials and payment/database
// # destinations never enter this request path or the browser bundle.
export async function proxyAdminCoupons(request, segments = []) {
  const headers = { "Cache-Control": "no-store" };
  const reject = (status, detail) =>
    Response.json({ detail }, { status, headers });
  const method = request.method;
  const isCollection = segments.length === 0;
  const isPlans = segments.length === 1 && segments[0] === "plans";
  const isCoupon =
    segments.length === 1 && /^[A-Za-z0-9_-]{3,30}$/.test(segments[0]);
  if (!isCollection && !isPlans && !isCoupon)
    return reject(404, "Coupon route not found.");
  if (!(
    method === "GET" ||
    (method === "POST" && isCollection) ||
    (method === "PATCH" && isCoupon && !isPlans)
  )) {
    return reject(405, "This coupon operation is not supported.");
  }
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ") || authorization.length > 8192)
    return reject(401, "Please sign in again.");

  try {
    const base = new URL(process.env.FASTAPI_INTERNAL_URL || "");
    if (
      !["http:", "https:"].includes(base.protocol) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    ) {
      throw new Error("Invalid internal destination");
    }
    const upstream = new URL(
      `${base.href.replace(/\/$/, "")}/admin/coupons${segments.length ? `/${encodeURIComponent(segments[0])}` : ""}`,
    );
    if (method === "GET" && isCollection) {
      // # Explicit query allowlist prevents turning this route into a generic proxy.
      const query = new URL(request.url).searchParams;
      for (const name of [
        "search",
        "status",
        "kind",
        "application",
        "page",
        "limit",
      ]) {
        if (query.has(name)) upstream.searchParams.set(name, query.get(name));
      }
    }
    let body;
    if (method !== "GET") {
      const expectedOrigin =
        process.env.APP_ORIGIN || new URL(request.url).origin;
      if (
        request.headers.get("origin") !== expectedOrigin ||
        request.headers.get("sec-fetch-site") === "cross-site"
      ) {
        return reject(403, "Request origin is not allowed.");
      }
      if (
        !/^application\/json(?:\s*;|$)/i.test(
          request.headers.get("content-type") || "",
        )
      )
        return reject(415, "Send a JSON request.");
      // # Enforce actual streamed bytes instead of trusting Content-Length.
      const reader = request.body?.getReader();
      let length = 0;
      const chunks = [];
      if (!reader) return reject(400, "A coupon payload is required.");
      // # Bound slow uploads as well as body size; a missing Content-Length cannot
      // # keep an authenticated request open indefinitely.
      let uploadTimer;
      const uploadDeadline = new Promise((_, rejectUpload) => {
        uploadTimer = setTimeout(
          () => rejectUpload(new Error("Upload timed out")),
          8000,
        );
      });
      try {
        while (true) {
          const { done, value } = await Promise.race([
            reader.read(),
            uploadDeadline,
          ]);
          if (done) break;
          length += value.byteLength;
          if (length > 65536) {
            await reader.cancel();
            return reject(413, "Coupon settings are too large.");
          }
          chunks.push(Buffer.from(value));
        }
      } catch {
        await reader.cancel().catch(() => {});
        return reject(408, "Coupon upload timed out or was interrupted.");
      } finally {
        clearTimeout(uploadTimer);
        reader.releaseLock();
      }
      try {
        const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!input || Array.isArray(input) || typeof input !== "object")
          return reject(400, "Coupon settings must be an object.");
        body = JSON.stringify(input);
      } catch {
        return reject(400, "Invalid coupon JSON.");
      }
    }
    const response = await fetch(upstream, {
      method,
      headers: {
        Authorization: authorization,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    const data = await response.json();
    if (!response.ok) {
      // # Strip FastAPI's validation input/context and all upstream headers.
      const detail =
        typeof data.detail === "string"
          ? data.detail
          : Array.isArray(data.detail)
            ? data.detail
                .map(
                  (item) =>
                    `${item.loc?.at(-1) || "Coupon"}: ${item.msg || "Invalid value"}`,
                )
                .slice(0, 5)
                .join(" ")
            : "Coupon request could not be completed.";
      return reject(response.status, detail);
    }
    return Response.json(data, { status: response.status, headers });
  } catch {
    return reject(
      503,
      "Coupon management is temporarily unavailable. Refresh before retrying a change.",
    );
  }
}
