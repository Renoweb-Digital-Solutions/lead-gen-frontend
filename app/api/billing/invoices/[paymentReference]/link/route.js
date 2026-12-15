/** # Explicit customer invoice-link request. Never prefetch or retry this POST:
 * FastAPI verifies account/product ownership; the payment service owns quotas.
 * Only a selector crosses this route, never browser-provided user IDs or URLs.
 */
import { billingCheckoutProxy } from "@/app/lib/server/billingCheckout";
export const runtime = "nodejs";
/** Resolve Next's async route parameters and forward one protected operation. */
export async function POST(request, { params }) {
  const { paymentReference } = await params;
  return billingCheckoutProxy(request, "invoice-link", paymentReference);
}
