import { paymentReceipt } from "../../../lib/server/paymentReceipt";
import { BillingError } from "../../../lib/server/payments";

export const runtime = "nodejs";

export async function GET(request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
  try {
    return Response.json(await paymentReceipt(request), { headers });
  } catch (error) {
    // # Database details, provider payloads and private configuration never reach
    // # this page. Only deliberate, sanitized billing errors are user-visible.
    return Response.json(
      {
        detail:
          error instanceof BillingError
            ? error.message
            : "Your payment details could not be loaded. Please try again.",
      },
      { status: error instanceof BillingError ? error.status : 503, headers },
    );
  }
}
