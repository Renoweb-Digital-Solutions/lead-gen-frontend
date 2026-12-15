import "server-only";
import { receiptInvoice } from "./receiptInvoice";
import { billingIdentity } from "./billingIdentity";
import { billingCheckoutProxy } from "./billingCheckout";
import { paymentReadDatabase } from "./paymentReadDatabase";
import { BillingError } from "./payments";

const REFERENCE = /^[A-Za-z0-9_-]{1,200}$/;
const finite = (value) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const text = (value) =>
  typeof value === "string" ? value.slice(0, 200) : null;
function date(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export async function paymentReceipt(request) {
  const query = new URL(request.url).searchParams;
  const kind = query.get("kind");
  const id = query.get("id");
  const paymentId = query.get("paymentId");
  if (
    !["orders", "subscriptions"].includes(kind) ||
    !REFERENCE.test(id || "") ||
    (paymentId !== null && !/^pay_[A-Za-z0-9]{1,100}$/.test(paymentId))
  )
    throw new BillingError("This payment reference is invalid.", 422);

  // # FastAPI checks the current account (including suspension) and reference
  // # ownership against the payment API on every receipt request. This request
  // # cannot activate a plan, accept a gateway signature, or grant credits.
  const statusUrl = new URL(request.url);
  statusUrl.search = new URLSearchParams({
    action: "status",
    kind,
    id,
  }).toString();
  const upstream = await billingCheckoutProxy(
    new Request(statusUrl, { headers: request.headers }),
  );
  const state = await upstream.json();
  if (!upstream.ok)
    throw new BillingError(
      state.detail || "Payment confirmation is unavailable.",
      upstream.status,
    );

  const account = billingIdentity(request);
  const db = await paymentReadDatabase();
  const subscription = kind === "subscriptions";
  const referenceField = subscription ? "subscriptionId" : "orderId";
  const options = { maxTimeMS: 8000 };
  // # Scope the purchase before joining any receipt data. Even legacy ledger
  // # rows without an application field must match this owned SIMPLEADS record.
  const purchase = await db.collection(kind).findOne(
    { [referenceField]: id, userId: account.id, application: "SIMPLEADS" },
    {
      ...options,
      projection: {
        _id: 0,
        planId: 1,
        status: 1,
        rzpSubscriptionId: 1,
        rzpOrderId: 1,
        planAmount: 1,
        totalCheckoutAmount: 1,
        planNetAmount: 1,
        discountAmount: 1,
        addonTotal: 1,
        selectedAddons: 1,
        taxBreakdown: 1,
        planCurrency: 1,
        orderAmount: 1,
        orderCurrency: 1,
        creditsPerCycle: 1,
        creditsAllocated: 1,
        currentPeriodStart: 1,
        currentPeriodEnd: 1,
      },
    },
  );
  if (!purchase) throw new BillingError("Payment reference not found.", 404);

  // ========================================================================
  // # Match the service's two supported ledger identifiers.
  // subscription.authenticated can omit the payment entity. For discounted or
  // add-on upfront purchases the service then records the paid first cycle as
  // rzp_pay_<internal subscriptionId>_c1, rather than the SDK's pay_* identifier.
  // Restrict this compatibility branch to that exact first-cycle identifier AND
  // its stored authenticated webhook for this purchase's provider subscription.
  // The URL paymentId is only a selector; it cannot replace positive ledger
  // evidence or the live FastAPI confirmation/ownership checks above and below.
  // Never copy the callback ID onto the synthetic receipt as a verified ID.
  // ========================================================================
  const paymentSelector = paymentId
    ? {
        $and: [
          {
            $or: [
              { paymentId },
              ...(subscription &&
              /^sub_[A-Za-z0-9]{1,100}$/.test(purchase.rzpSubscriptionId || "")
                ? [
                    {
                      paymentId: `rzp_pay_${id}_c1`,
                      "rawPayload.event": "subscription.authenticated",
                      "rawPayload.payload.subscription.entity.id":
                        purchase.rzpSubscriptionId,
                    },
                  ]
                : []),
            ],
          },
        ],
      }
    : {};

  const [transaction, plan] = await Promise.all([
    db.collection("payment_transactions").findOne(
      {
        [referenceField]: id,
        userId: account.id,
        $or: [
          { application: "SIMPLEADS" },
          { application: { $exists: false } },
        ],
        status: { $in: ["SUCCESS", "PAID", "COMPLETED"] },
        // # Zero-value mandate authorizations are not paid plan purchases.
        amount: { $gt: 0 },
        ...paymentSelector,
      },
      {
        ...options,
        sort: { createdAt: -1, _id: -1 },
        projection: {
          _id: 0,
          paymentId: 1,
          amount: 1,
          currency: 1,
          createdAt: 1,
          paymentMethod: 1,
        },
      },
    ),
    db.collection("plans").findOne(
      { planId: purchase.planId, application: "SIMPLEADS" },
      {
        ...options,
        projection: {
          _id: 0,
          name: 1,
          billingType: 1,
          intervalType: 1,
          intervals: 1,
        },
      },
    ),
  ]);

  // # SDK/URL paymentId is only a lookup selector. Success requires both the
  // # service's webhook-backed confirmation and its own persisted paid ledger.
  // # Missing historical records (including cleaned test data) stay unconfirmed.
  const confirmed = state.paymentConfirmed === true && Boolean(transaction);
  // # Invoice details are joined only after payment is verified. Bind to this
  // exact transaction so renewals never inherit first-cycle coupons or add-ons.
  const invoice = confirmed
    ? await receiptInvoice(db, account.id, "SIMPLEADS", id, transaction)
    : null;
  const failed =
    !confirmed &&
    ["FAILED", "EXPIRED", "CANCELLED", "DECLINED"].includes(state.status);
  const providerId = subscription
    ? purchase.rzpSubscriptionId
    : purchase.rzpOrderId;
  const reference = transaction?.paymentId;
  const method =
    typeof transaction?.paymentMethod === "string"
      ? transaction.paymentMethod.toUpperCase()
      : null;
  return {
    status: confirmed ? "success" : failed ? "failed" : "pending",
    receipt: {
      invoice,
      reference: id,
      kind,
      providerReference: /^(?:sub|order)_[A-Za-z0-9]{1,100}$/.test(
        providerId || "",
      )
        ? providerId
        : null,
      transactionReference: confirmed ? text(reference) : null,
      razorpayPaymentId:
        confirmed && /^pay_[A-Za-z0-9]{1,100}$/.test(reference || "")
          ? reference
          : null,
      amountPaid: confirmed ? finite(transaction.amount) : null,
      expectedAmount: finite(
        subscription
          ? (purchase.totalCheckoutAmount ?? purchase.planAmount)
          : purchase.orderAmount,
      ),
      currency: text(
        confirmed
          ? transaction.currency
          : subscription
            ? purchase.planCurrency
            : purchase.orderCurrency,
      ),
      paidAt: confirmed ? date(transaction.createdAt) : null,
      planName: text(plan?.name) || "Simpleads plan",
      planId: text(purchase.planId),
      billingType: text(plan?.billingType),
      intervalType: text(plan?.intervalType),
      intervals: finite(plan?.intervals),
      credits: finite(
        subscription ? purchase.creditsPerCycle : purchase.creditsAllocated,
      ),
      periodStart: date(purchase.currentPeriodStart),
      periodEnd: date(purchase.currentPeriodEnd),
      membershipStatus: text(state.status),
      paymentMethod: [
        "UPI",
        "CARD",
        "NETBANKING",
        "WALLET",
        "EMI",
        "ENACH",
      ].includes(method)
        ? method
        : null,
      // # No per-payment credit delivery receipt is exposed by existing APIs.
      // # Never infer delivery from a total balance or payment success alone.
      creditDelivery: "not_verified",
      // # Purchase snapshots preserve the reviewed first-cycle basket. Only safe
      // display fields are projected: raw asset keys/download URLs remain private.
      planNetAmount: finite(
        subscription ? purchase.planAmount : purchase.planNetAmount,
      ),
      discountAmount: finite(purchase.discountAmount),
      addonTotal: finite(purchase.addonTotal),
      selectedAddons: Array.isArray(purchase.selectedAddons)
        ? purchase.selectedAddons
            .filter((item) => item && typeof item === "object")
            .map((item) => ({
              productId: text(item.productId),
              name: text(item.name),
              fileType: text(item.fileType),
              unitPrice: finite(item.unitPrice),
            }))
        : [],
      taxBreakdown: purchase.taxBreakdown && {
        baseAmount: finite(purchase.taxBreakdown.baseAmount),
        gstAmount: finite(purchase.taxBreakdown.gstAmount),
        cgstAmount: finite(purchase.taxBreakdown.cgstAmount),
        sgstAmount: finite(purchase.taxBreakdown.sgstAmount),
        igstAmount: finite(purchase.taxBreakdown.igstAmount),
        gstRate: finite(purchase.taxBreakdown.gstRate),
      },
    },
  };
}
