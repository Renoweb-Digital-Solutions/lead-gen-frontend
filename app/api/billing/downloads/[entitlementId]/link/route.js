/** # Explicit download action; only FastAPI can request a short-lived storage URL. */
import { billingCheckoutProxy } from "../../../../../lib/server/billingCheckout";

export const runtime = "nodejs";

/** Await Next.js dynamic params; user IDs and asset paths are never accepted. */
export async function POST(request, { params }) {
  const { entitlementId } = await params;
  return billingCheckoutProxy(request, "download-link", entitlementId);
}
