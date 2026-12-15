/**
 * # Account-private invoice projection for the verified payment receipt.
 * Called only after paymentReceipt validates the live account, owned purchase,
 * and successful positive ledger. Join the immutable invoice by that ledger's
 * payment ID, reference, product, owner and currency; never by callback alone.
 * Only explicit display fields leave this module. Asset keys, raw webhooks,
 * signed URLs, customer email and storage internals remain server-side.
 */
import "server-only";

/** Read historical line items for exactly the verified transaction, or null.
 * Missing/inconsistent invoices must not be replaced with today's catalog or
 * mutable subscription basket: renewals may have different discounts/add-ons.
 * Amounts are stored base currency units, not paise/cents. This read has no writes.
 */
export async function receiptInvoice(
  db,
  accountId,
  application,
  referenceId,
  transaction,
) {
  const invoice = await db.collection("invoices").findOne(
    {
      userId: accountId,
      application,
      referenceId,
      paymentId: transaction.paymentId,
      currency: transaction.currency,
      totalPaid: transaction.amount,
    },
    {
      maxTimeMS: 8000,
      projection: {
        _id: 0,
        invoiceNumber: 1,
        issuedAt: 1,
        planOriginalAmount: 1,
        planDiscountAmount: 1,
        planNetAmount: 1,
        couponCode: 1,
        "addonItems.productId": 1,
        "addonItems.name": 1,
        "addonItems.fileType": 1,
        "addonItems.unitPrice": 1,
        addonTotal: 1,
        totalPaid: 1,
        baseAmount: 1,
        gstRate: 1,
        gstAmount: 1,
        cgstAmount: 1,
        sgstAmount: 1,
        igstAmount: 1,
        "customer.gstin": 1,
        "customer.companyName": 1,
        "customer.billingAddress": 1,
        "customer.stateName": 1,
        "supplier.companyName": 1,
        "supplier.gstin": 1,
        "supplier.sacCode": 1,
      },
    },
  );
  if (!invoice) return null;
  // # Bound all stored strings/lists too: legacy records are not trusted JSX data.
  const text = (value, max = 200) =>
    typeof value === "string" ? value.slice(0, max) : null;
  const amount = (value) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : null;
  return {
    number: text(invoice.invoiceNumber),
    planOriginalAmount: amount(invoice.planOriginalAmount),
    discount: amount(invoice.planDiscountAmount),
    planNetAmount: amount(invoice.planNetAmount),
    couponCode: text(invoice.couponCode),
    addonTotal: amount(invoice.addonTotal),
    totalPaid: amount(invoice.totalPaid),
    addons: Array.isArray(invoice.addonItems)
      ? invoice.addonItems.slice(0, 50).map((item) => ({
          id: text(item?.productId),
          name: text(item?.name),
          fileType: text(item?.fileType, 30),
          unitPrice: amount(item?.unitPrice),
        }))
      : [],
    tax: {
      base: amount(invoice.baseAmount),
      rate: amount(invoice.gstRate),
      total: amount(invoice.gstAmount),
      cgst: amount(invoice.cgstAmount),
      sgst: amount(invoice.sgstAmount),
      igst: amount(invoice.igstAmount),
    },
    customer: {
      gstin: text(invoice.customer?.gstin),
      company: text(invoice.customer?.companyName),
      address: text(invoice.customer?.billingAddress, 2000),
      state: text(invoice.customer?.stateName),
    },
    supplier: {
      company: text(invoice.supplier?.companyName),
      gstin: text(invoice.supplier?.gstin),
      sac: text(invoice.supplier?.sacCode),
    },
  };
}
