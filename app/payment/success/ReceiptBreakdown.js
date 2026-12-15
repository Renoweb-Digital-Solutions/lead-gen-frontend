/**
 * # Read-only itemized invoice shown inside the verified payment result.
 * Receives only the server's allowlisted, account-scoped invoice snapshot.
 * GST is inclusive, coupon savings apply to the plan, and the combined add-on
 * total is authoritative (bundle prices may differ from individual unit prices).
 * This component never fetches data, calculates tax, or changes payment state.
 */
import Link from "next/link";
import s from "./ReceiptBreakdown.module.css";

/** Render money only when recorded; missing historical values stay explicit. */
function money(value, currency) {
  return typeof value === "number" && Number.isFinite(value)
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(
        value,
      )
    : "Not recorded";
}

/** Display the payment's invoice, purchased resources and business tax details. */
export default function ReceiptBreakdown({ invoice, currency }) {
  if (!invoice)
    return (
      <p className={s.notice}>
        Itemized invoice details are not available yet.
      </p>
    );
  const { tax, customer, supplier } = invoice;
  return (
    <section className={s.section} aria-label="Payment breakdown">
      <div className={s.heading}>
        <h3>Everything in this payment</h3>
        <span>{invoice.number}</span>
      </div>
      <dl className={s.rows}>
        <div>
          <dt>Plan price</dt>
          <dd>{money(invoice.planOriginalAmount, currency)}</dd>
        </div>
        {invoice.discount > 0 && (
          <div className={s.saving}>
            <dt>
              Coupon savings{" "}
              {invoice.couponCode && <strong>({invoice.couponCode})</strong>}
            </dt>
            <dd>&minus;{money(invoice.discount, currency)}</dd>
          </div>
        )}
        <div>
          <dt>Plan after discount</dt>
          <dd>{money(invoice.planNetAmount, currency)}</dd>
        </div>
        {invoice.addonTotal > 0 && (
          <div>
            <dt>One-time add-ons</dt>
            <dd>{money(invoice.addonTotal, currency)}</dd>
          </div>
        )}
        <div className={s.total}>
          <dt>Total paid</dt>
          <dd>{money(invoice.totalPaid, currency)}</dd>
        </div>
      </dl>
      {invoice.addons.length > 0 && (
        <div className={s.block}>
          <h4>Included digital resources</h4>
          <ul>
            {invoice.addons.map((item, index) => (
              <li key={`${item.id}-${index}`}>
                <span>{item.name || item.id || "Digital resource"}</span>
                {item.fileType && <small>{item.fileType}</small>}
              </li>
            ))}
          </ul>
          <p>
            One-time purchase. These resources are not charged again on renewal.
          </p>
          <Link href="/dashboard/downloads">Open your downloads &rarr;</Link>
        </div>
      )}
      {currency === "INR" && tax.total !== null && (
        <div className={s.block}>
          <h4>GST included{tax.rate !== null ? ` \u00b7 ${tax.rate}%` : ""}</h4>
          <dl className={s.rows}>
            <div>
              <dt>Before tax</dt>
              <dd>{money(tax.base, currency)}</dd>
            </div>
            {tax.cgst > 0 && (
              <div>
                <dt>CGST</dt>
                <dd>{money(tax.cgst, currency)}</dd>
              </div>
            )}
            {tax.sgst > 0 && (
              <div>
                <dt>SGST</dt>
                <dd>{money(tax.sgst, currency)}</dd>
              </div>
            )}
            {tax.igst > 0 && (
              <div>
                <dt>IGST</dt>
                <dd>{money(tax.igst, currency)}</dd>
              </div>
            )}
            <div>
              <dt>Total GST</dt>
              <dd>{money(tax.total, currency)}</dd>
            </div>
          </dl>
          <p>Included in the total paid above.</p>
        </div>
      )}
      {(customer.gstin || customer.company || customer.address) && (
        <div className={s.block}>
          <h4>Business invoice details</h4>
          <dl className={s.business}>
            {customer.company && (
              <div>
                <dt>Company</dt>
                <dd>{customer.company}</dd>
              </div>
            )}
            {customer.gstin && (
              <div>
                <dt>GSTIN</dt>
                <dd>{customer.gstin}</dd>
              </div>
            )}
            {customer.address && (
              <div>
                <dt>Billing address</dt>
                <dd>{customer.address}</dd>
              </div>
            )}
            {customer.state && (
              <div>
                <dt>State</dt>
                <dd>{customer.state}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
      {supplier.gstin && (
        <p className={s.notice}>
          {supplier.company} &middot; GSTIN {supplier.gstin}
          {supplier.sac ? ` \u00b7 SAC ${supplier.sac}` : ""}
        </p>
      )}
    </section>
  );
}
