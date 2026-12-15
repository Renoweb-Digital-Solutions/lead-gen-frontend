/** # Retired local PDF export: customer receipts now use the governed invoice
 * POST. Returning 410 ensures an old URL cannot bypass the backend daily quota.
 * The current UI uses /api/billing/invoices/:paymentReference/link explicitly.
 */
export const runtime = "nodejs";
/** Reject legacy export without reading customer data or issuing an R2 link. */
export async function GET() {
  return Response.json(
    {
      detail:
        "Use Download invoice to request a secure, limited-time PDF link.",
      code: "INVOICE_DOWNLOAD_MOVED",
    },
    { status: 410, headers: { "Cache-Control": "private, no-store" } },
  );
}
