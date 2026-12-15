# Checkout and purchased resources

Billing plan buttons open `/checkout?planId=...`. The authenticated checkout uses
the existing `renoweb-theme-dark` preference and offers one optional bundle,
coupon entry, phone collection, and INR business invoice details. Nothing is
selected or purchased automatically.

## Server boundary

Browser requests use same-origin Next.js routes. Next.js derives the visitor IP
and forwards the signed session to FastAPI. FastAPI calls the private Payment
Microservice; its credentials and private asset metadata never enter Next.js.
Existing server-only MongoDB billing reads remain display projections.

| Next.js endpoint | FastAPI endpoint |
| --- | --- |
| `GET /api/billing/checkout-context?planId=...` | `GET /billing/checkout-context` |
| `POST /api/billing/checkout-preview` | `POST /billing/checkout-preview` |
| `POST /api/billing` | `POST /billing/checkout` |
| `GET /api/billing?action=status&kind=...&id=...` | `GET /billing/status` |
| `GET /api/billing/downloads` | `GET /billing/downloads` |
| `POST /api/billing/downloads/:entitlementId/link` | `POST /billing/downloads/:entitlementId/link` |

The existing environment variables remain `FASTAPI_INTERNAL_URL`,
`BILLING_GEO_INTERNAL_SECRET`, `APP_ORIGIN`, and the existing billing read database
configuration. Regional pricing retains the existing trusted-ingress policy.
No new payment or storage secret belongs in a public frontend environment variable.

## Pricing and lifecycle

- Preview owns the amount, coupon discount, bundle total, and included tax.
  Client arithmetic only converts the reviewed total to integer minor units for
  `expectedTotal`; FastAPI independently recalculates it before purchase creation.
- Preview requests are debounced and stale responses are ignored. Payment stays
  unavailable until the latest basket has a valid quote. A price change refreshes
  the same basket without losing customer input or automatically opening Razorpay.
- Coupons affect the plan only. Bundles are one-time purchases; renewals show the
  regular plan amount and actual catalog interval.
- GSTIN is optional and INR-only. A supplied GSTIN requires company name and
  billing address. GST is included in the displayed total; GSTIN does not reduce it.
- The service controls upsell eligibility. EUR upsells remain unavailable until
  explicit EUR product pricing exists. Already-owned resources stay visible with
  badges; the full selected bundle price still applies.
- The official Razorpay SDK loads before purchase creation. Dismissed checkouts
  reuse only the same account, selections, contact details, invoice information,
  and reviewed total. Purchase POSTs are never automatically retried.
- Razorpay callbacks navigate to `/payment/success`. Only server verification and
  persisted payment evidence establish success; the browser never grants credits.

## Purchased resources

`/dashboard/downloads` lists the authenticated account's resources. An email
`?entitlement=...` selector highlights a matching resource and never starts a
download. An explicit Download click requests one temporary HTTPS link from
FastAPI. Listing, navigation, and refresh do not consume download allowance.

Frontend files were formatted and reviewed as source. Frontend tests, builds,
browser checks, screenshots, and visual acceptance are intentionally left to the
user. Live payment, webhook, and storage delivery require the configured services.


## Governed customer invoice downloads

History rows and verified success pages use a single explicit invoice action:
`POST /api/billing/invoices/:paymentReference/link` (empty JSON body) ->
FastAPI `POST /billing/invoices/:payment_reference/link` -> payment service.
The facade reads the invoice first, enforces authenticated user AND application,
then issues exactly one `POST /api/v1/invoices/:invoiceId/download-link` with the
server-derived user ID. No owner or R2 object key is accepted from the browser.
The response projects only the invoice identity, safe HTTPS URL, filename and TTL.
There is no automatic POST retry and no link prefetch during history rendering.

The shared frontend action blocks duplicate requests, enforces a 15-second retry
cooldown with countdown text, and coordinates retry timestamps across components
and tabs using optional localStorage (no tokens or signed URLs are stored there).
An unexpired signed URL remains only in component memory and is reused without
another quota-consuming request. Expiry is measured from before issuance; an
expired/ambiguous request never triggers an automatic replacement. Account changes
and unmount abort pending requests and discard cached links. Browser controls are
best-effort UX, not the authorization/quota authority.

The service controls the daily limit, currently `invoiceMaxDownloads=5` per invoice
per IST calendar day. FastAPI preserves HTTP 403 `INVOICE_DOWNLOAD_LIMIT_REACHED`
and reconstructs its bounded safe message, including the backend-provided limit.
On this code, the frontend disables that invoice action until the next midnight
IST and tells the customer to try tomorrow. It never invents remaining-download
counts. Unknown internal 401/403 responses remain service-configuration errors.
Signed R2 links are reusable during their TTL: this is a link-issuance quota, not
an absolute cap on file reads. Admin invoice routes are never used by customers.

Previous Next.js-generated customer PDF downloads are retired: legacy
`GET /api/billing/receipt/pdf` returns 410 and cannot bypass the invoice quota.
The PDF now comes from the service's archived invoice, including historical
coupon, add-on and GST details. Missing archival is generated on demand by the
service; its converter and R2 credentials must be correctly configured.

Validation: offline backend tests cover canonical/synthetic selectors, user and
application isolation before any quota write, HTTPS/TTL checks, exact single POST
behavior and preservation of dynamic quota messages. No frontend tests, browser
checks, live invoice issuance, or R2 quota-consuming checks were performed.
