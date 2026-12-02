import { proxyAdminCoupons } from "@/app/lib/server/adminCoupons";

export const runtime = "nodejs";

// # Next.js 16 route params are asynchronous. The adapter allows only one code or plans.
export async function GET(request, { params }) {
  const { path } = await params;
  return proxyAdminCoupons(request, path);
}

export async function PATCH(request, { params }) {
  const { path } = await params;
  return proxyAdminCoupons(request, path);
}
