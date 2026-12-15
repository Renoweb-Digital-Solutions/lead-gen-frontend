import { billingCheckoutProxy } from "../../lib/server/billingCheckout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// # FastAPI verifies the current user, regional policy and payment-reference ownership.
export async function GET(request) {
  return billingCheckoutProxy(request);
}
export async function POST(request) {
  return billingCheckoutProxy(request);
}
