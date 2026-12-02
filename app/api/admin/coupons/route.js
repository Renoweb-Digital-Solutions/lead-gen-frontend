import { proxyAdminCoupons } from "@/app/lib/server/adminCoupons";

export const runtime = "nodejs";

// # The browser enters here; FastAPI verifies the current administrator for every operation.
export async function GET(request) {
  return proxyAdminCoupons(request);
}

export async function POST(request) {
  return proxyAdminCoupons(request);
}
