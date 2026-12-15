/** # Private purchased-file list; upstream resolves identity from the authenticated session. */
import { billingCheckoutProxy } from "../../../lib/server/billingCheckout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Listing entitlements does not generate links or consume download allowance. */
export async function GET(request) {
  return billingCheckoutProxy(request, "downloads");
}
