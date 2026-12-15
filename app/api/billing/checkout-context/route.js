/** # Checkout context facade: FastAPI validates the account, plan and regional policy. */
import { billingCheckoutProxy } from "../../../lib/server/billingCheckout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Load safe catalog and initial pricing; never create a purchase on navigation. */
export async function GET(request) {
  return billingCheckoutProxy(request, "context");
}
