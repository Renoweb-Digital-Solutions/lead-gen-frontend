/** # Read-only basket calculator; discounts and tax are computed by the payment service. */
import { billingCheckoutProxy } from "../../../lib/server/billingCheckout";

export const runtime = "nodejs";

/** Forward selection intent with server-derived visitor IP, never a client price. */
export async function POST(request) {
  return billingCheckoutProxy(request, "preview");
}
