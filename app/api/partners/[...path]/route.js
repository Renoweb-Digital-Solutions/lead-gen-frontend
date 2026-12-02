import { partnerProxy } from "@/app/lib/server/partners";

export const runtime = "nodejs";

// # Keep an explicit method surface; the adapter further allowlists each operation.
async function handle(request, { params }) {
  const { path } = await params;
  return partnerProxy(request, path);
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
