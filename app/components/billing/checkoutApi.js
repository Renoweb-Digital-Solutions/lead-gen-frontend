"use client";
/** # Browser transport for dedicated checkout and purchased digital files.
 * Next.js adds trusted visitor IP and FastAPI validates the current user. This
 * module forwards selection only; service responses own pricing and fulfillment.
 * Pending Razorpay references are kept in memory for the exact account/basket.
 * No purchase or download-link mutation is automatically retried.
 */

let sdkRequest;
let pendingCheckout;
let closeGateway;
let checkoutGeneration = 0;

/** # Never deliver a late response into a different signed-in browser account. */
function assertAccount(token) {
  if (!token || localStorage.getItem("renoweb_jwt") !== token)
    throw new Error("Your account changed. Reopen checkout to continue.");
}

/** Forward a single request; normalize only the safe proxy message and stable code. */
async function request(token, path, options = {}) {
  assertAccount(token);
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
    // # Navigation cancellation and a bounded transport deadline both apply.
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(60000)])
      : AbortSignal.timeout(60000),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const data = await response.json().catch(() => null);
  assertAccount(token);
  if (!response.ok || !data) {
    const error = new Error(
      data?.detail || "Billing is temporarily unavailable.",
    );
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

/** Load a plan, its eligible bundles and initial whole-basket preview. */
export function getCheckoutContext(token, planId, signal) {
  return request(
    token,
    `/api/billing/checkout-context?${new URLSearchParams({ planId })}`,
    { signal },
  );
}

/** Reprice selection without reserving a coupon or creating a gateway purchase. */
export function previewCheckout(token, basket, signal) {
  return request(token, "/api/billing/checkout-preview", {
    method: "POST",
    body: JSON.stringify(basket),
    signal,
  });
}

/** Listing owned files is read-only and does not consume download quota. */
export function getPurchasedDownloads(token, signal) {
  return request(token, "/api/billing/downloads", { signal });
}

/** Generate a signed file URL exactly once for an explicit customer action. */
export function getPurchasedDownloadLink(token, entitlementId, signal) {
  return request(
    token,
    `/api/billing/downloads/${encodeURIComponent(entitlementId)}/link`,
    {
      method: "POST",
      body: "{}",
      signal,
    },
  );
}

/** Load the official public SDK before creating anything on the payment backend. */
function razorpaySdk() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!sdkRequest) {
    sdkRequest = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      const timer = setTimeout(
        () => finish(new Error("Secure checkout took too long to load.")),
        15000,
      );
      /** Release failed loads so an explicit later attempt can fetch the SDK again. */
      function finish(error) {
        clearTimeout(timer);
        script.onload = null;
        script.onerror = null;
        if (error || !window.Razorpay) {
          script.remove();
          sdkRequest = undefined;
          reject(error || new Error("Secure checkout could not load."));
        } else resolve(window.Razorpay);
      }
      script.onload = () => finish();
      script.onerror = () =>
        finish(new Error("Check your connection and try checkout again."));
      document.head.appendChild(script);
    });
  }
  return sdkRequest;
}

/** Close only this page's provider UI on navigation/account changes; never cancel funds. */
export function releaseCheckout() {
  // # Invalidate SDK/network work started by an unmounted checkout. A late SDK
  // download must not create a purchase after the buyer has left the page.
  checkoutGeneration += 1;
  closeGateway?.();
  closeGateway = undefined;
}

/** # Create or resume one exact basket; callbacks only navigate to server verification.
 * Coupon, bundle, contact, invoice information and expectedTotal are part of the
 * fingerprint. A changed basket can never reuse a differently priced mandate.
 * An uncertain POST remains an error and is never automatically repeated.
 */
export async function startCheckout(
  planId,
  phone,
  { token, basket = {} } = {},
) {
  const generation = checkoutGeneration;
  /** Preserve the page lifecycle as well as account identity across every await. */
  function assertCheckout() {
    assertAccount(token);
    if (generation !== checkoutGeneration)
      throw new Error("Checkout was closed. Reopen it before continuing.");
  }
  const Razorpay = await razorpaySdk();
  assertCheckout();
  const purchase = { planId, phone, ...basket };
  const fingerprint = JSON.stringify([token, purchase]);
  let receipt =
    pendingCheckout?.fingerprint === fingerprint
      ? pendingCheckout.receipt
      : null;
  if (receipt) {
    const status = await request(
      token,
      `/api/billing?${new URLSearchParams({ action: "status", kind: receipt.kind, id: receipt.id })}`,
    );
    assertCheckout();
    if (status.paymentConfirmed) {
      window.location.assign(
        `/payment/success?${new URLSearchParams({ kind: receipt.kind, id: receipt.id })}`,
      );
      return { status: "verifying" };
    }
    if (["FAILED", "EXPIRED", "CANCELLED", "COMPLETED"].includes(status.status))
      receipt = null;
  }
  if (!receipt) {
    assertCheckout();
    receipt = await request(token, "/api/billing", {
      method: "POST",
      body: JSON.stringify(purchase),
    });
    pendingCheckout = { fingerprint, receipt };
  }
  assertCheckout();
  if (
    receipt.gateway !== "RAZORPAY" ||
    !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(receipt.key || "") ||
    !["orders", "subscriptions"].includes(receipt.kind) ||
    !/^[A-Za-z0-9_-]{1,200}$/.test(receipt.id || "") ||
    !(
      receipt.kind === "subscriptions"
        ? /^sub_[A-Za-z0-9]+$/
        : /^order_[A-Za-z0-9]+$/
    ).test(receipt.providerId || "") ||
    !Number.isSafeInteger(receipt.amount) ||
    receipt.amount <= 0 ||
    !["INR", "USD", "EUR"].includes(receipt.currency)
  )
    throw new Error(
      "The payment reference could not be validated. Review billing before retrying.",
    );
  return new Promise((resolve, reject) => {
    let settled = false;
    let gateway;
    /** Settle callback/dismiss/failure races once and release this modal's resources. */
    function finish(result, error) {
      if (settled) return;
      settled = true;
      closeGateway = undefined;
      if (error || result?.status === "cancelled") gateway?.close();
      if (error) reject(error);
      else resolve(result);
    }
    gateway = new Razorpay({
      key: receipt.key,
      name: "Simpleads",
      description: receipt.description,
      ...(receipt.kind === "subscriptions"
        ? { subscription_id: receipt.providerId }
        : {
            order_id: receipt.providerId,
            amount: receipt.amount,
            currency: receipt.currency,
          }),
      prefill: receipt.prefill,
      theme: { color: "#2563eb", backdrop_color: "rgba(11, 18, 32, 0.6)" },
      /** A provider callback selects an owned result; only signed webhooks establish funds. */
      handler(result) {
        try {
          assertCheckout();
        } catch {
          finish({ status: "cancelled" });
          return;
        }
        const query = new URLSearchParams({
          kind: receipt.kind,
          id: receipt.id,
        });
        if (/^pay_[A-Za-z0-9]{1,100}$/.test(result.razorpay_payment_id || ""))
          query.set("paymentId", result.razorpay_payment_id);
        finish({ status: "verifying" });
        window.location.assign(`/payment/success?${query}`);
      },
      modal: {
        ondismiss() {
          finish({ status: "dismissed" });
        },
      },
    });
    gateway.on("payment.failed", () =>
      finish(
        null,
        new Error(
          "Payment was not completed. Review your activity before retrying.",
        ),
      ),
    );
    closeGateway = () => finish({ status: "cancelled" });
    try {
      gateway.open();
    } catch {
      finish(
        null,
        new Error(
          "Secure checkout could not open. Your pending checkout is retained.",
        ),
      );
    }
  });
}

/** # Invoice link issuance consumes backend quota. One explicit POST, no retry. */
export function getInvoiceDownloadLink(token, paymentReference, signal) {
  return request(
    token,
    `/api/billing/invoices/${encodeURIComponent(paymentReference)}/link`,
    { method: "POST", body: "{}", signal },
  );
}
