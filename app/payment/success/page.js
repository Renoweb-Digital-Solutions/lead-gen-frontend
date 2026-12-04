import PaymentResult from "./PaymentResult";

export const metadata = {
  title: "Your payment | Simpleads",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaymentSuccessPage({ searchParams }) {
  const query = await searchParams;
  const single = (value) => (typeof value === "string" ? value : "");
  // # Local design preview only. This branch is unavailable in production and
  // # never calls the billing API, reads customer records, or creates a payment.
  if (process.env.NODE_ENV === "development" && single(query.preview) === "1") {
    return (
      <PaymentResult
        kind="subscriptions"
        reference="sub_PREVIEW_ONLY"
        paymentId=""
        previewReceipt={{
          reference: "sub_PREVIEW_ONLY",
          kind: "subscriptions",
          providerReference: "sub_DEMO_ANNUAL",
          razorpayPaymentId: "pay_DEMO_NOT_A_REAL_PAYMENT",
          transactionReference: "pay_DEMO_NOT_A_REAL_PAYMENT",
          amountPaid: 9999,
          expectedAmount: 9999,
          currency: "INR",
          paidAt: "2026-12-03T10:00:00.000Z",
          planName: "SimpleAds Pro Annual",
          planId: "simpleads_pro_annual_preview",
          billingType: "SUBSCRIPTION",
          intervalType: "YEAR",
          intervals: 1,
          credits: 1200,
          periodStart: "2026-12-03T10:00:00.000Z",
          periodEnd: "2027-12-03T10:00:00.000Z",
          membershipStatus: "ACTIVE",
          paymentMethod: "UPI",
          creditDelivery: "not_verified",
        }}
      />
    );
  }
  // # Handle both our SDK navigation and hosted-checkout return placeholders.
  // # These values only select a reference; the authenticated receipt endpoint
  // # verifies ownership and payment before displaying a success state.
  const kind =
    single(query.kind) ||
    (query.sub_id ? "subscriptions" : query.order_id ? "orders" : "");
  const id = single(query.id) || single(query.sub_id) || single(query.order_id);
  return (
    <PaymentResult
      kind={kind}
      reference={id}
      paymentId={single(query.paymentId)}
    />
  );
}
