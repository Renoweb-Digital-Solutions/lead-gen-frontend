"use client";
/**
 * # Dedicated plan + digital-resource checkout, mounted by /checkout/page.js.
 * Context, preview and purchase use authenticated same-origin billing helpers.
 * Financial facts always come from FastAPI/payment service. A quote fingerprint
 * prevents a stale preview from being paid; expectedTotal is a server-rechecked
 * minor-unit guard. SDK callbacks navigate to verification and never grant access.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Layers3,
  Loader2,
  LockKeyhole,
  Moon,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Sun,
  Tag,
  X,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { useSessionState } from "../hooks/useSessionState";
import {
  getCheckoutContext,
  previewCheckout,
  startCheckout,
  releaseCheckout,
} from "../components/billing/checkoutApi";
import { money } from "../components/billing/format";
import BundleSelector from "./BundleSelector";
import s from "./Checkout.module.css";

/** # Describe the real catalog interval without assuming monthly billing.
 * Older plans may omit intervals, which represents the service's single unit;
 * unknown interval types remain a generic recurring label rather than a promise.
 */
function cadence(plan) {
  if (plan?.billingType === "ONE_TIME") return "One-time payment";
  const unit = { DAY: "day", WEEK: "week", MONTH: "month", YEAR: "year" }[
    plan?.intervalType
  ];
  const count = plan?.intervals ?? 1;
  if (!unit || !Number.isInteger(count) || count < 1) return "Recurring plan";
  return count === 1 ? `Per ${unit}` : `Every ${count} ${unit}s`;
}

/** Keep optional textual purchase fields stable and omit empty values from requests. */
function optional(value) {
  return value.trim() || undefined;
}

/** Coordinate latest-only quote reads and one explicitly initiated purchase. */
function CheckoutContent({ planId, token, theme, toggleTheme }) {
  const [context, setContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [bundle, setBundle] = useState("");
  const [couponDraft, setCouponDraft] = useState("");
  const [coupon, setCoupon] = useState("");
  const [gstin, setGstin] = useState("");
  const [business, setBusiness] = useState(false);
  const [company, setCompany] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [quote, setQuote] = useState(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteRetry, setQuoteRetry] = useState(0);
  // # Bind errors to their basket so correcting a field clears obsolete feedback
  // immediately, even before the next debounced pricing request starts.
  const [quoteFailure, setQuoteFailure] = useState(null);
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState("");
  const [notice, setNotice] = useState("");
  const live = useRef(false);
  const submitting = useRef(false);
  const sequence = useRef(0);
  const requestRef = useRef(null);
  const previewSequence = useRef(0);
  const currency = context?.currency || context?.plan?.currency;
  const basket = {
    planId,
    ...(coupon ? { couponCode: coupon } : {}),
    ...(bundle && context?.upsellAllowed ? { addonBundleId: bundle } : {}),
    ...(business && gstin && currency === "INR" ? { gstin } : {}),
  };
  const fingerprint = JSON.stringify(basket);
  const currentQuote = quote?.fingerprint === fingerprint ? quote.value : null;
  const quoteError =
    quoteFailure?.fingerprint === fingerprint ? quoteFailure.message : "";
  const gstinError =
    business && gstin && quoteError && /GSTIN/.test(quoteFailure?.code || "")
      ? quoteError
      : "";
  // # A failed preview is a settled state, not an indefinitely pending amount.
  // Payment still requires a successful quote matching the exact current basket.
  const quotePending = Boolean(context) && !currentQuote && !quoteError;
  const unavailableLabel = gstinError ? "Check GSTIN" : "Unavailable";
  const plan = context?.plan;
  const recurring = plan?.billingType === "SUBSCRIPTION";
  const bundles = context?.upsellAllowed ? context.bundles || [] : [];
  const owned = new Set(
    currentQuote?.alreadyOwnedProductIds ||
      context?.preview?.alreadyOwnedProductIds ||
      [],
  );

  // ========================================================================
  // # ACCOUNT/PLAN LIFECYCLE
  // Abort reads and immediately remove private state on revoked or switched
  // sessions. Context reads never create or cancel a provider purchase.
  // ========================================================================
  useEffect(() => {
    live.current = true;
    const request = ++sequence.current;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    setContext(null);
    setQuote(null);
    setBundle("");
    setCoupon("");
    setCouponDraft("");
    setGstin("");
    setBusiness(false);
    setCompany("");
    setAddress("");
    setPhone("");
    setQuoteFailure(null);
    setPayError("");
    setNotice("");
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(planId)) {
      setLoadError("Choose a plan from billing to start checkout.");
      setLoading(false);
    } else {
      getCheckoutContext(token, planId, controller.signal)
        .then((result) => {
          if (!live.current || sequence.current !== request) return;
          setContext(result);
          setQuote({
            fingerprint: JSON.stringify({ planId }),
            value: result.preview,
          });
        })
        .catch((error) => {
          if (live.current && !controller.signal.aborted)
            setLoadError(error.message);
        })
        .finally(() => {
          if (live.current && sequence.current === request) setLoading(false);
        });
    }
    return () => {
      live.current = false;
      controller.abort();
      requestRef.current?.abort();
      releaseCheckout();
    };
  }, [planId, reload, token]);

  // ========================================================================
  // # DEBOUNCED AUTHORITATIVE QUOTE
  // The render fingerprint invalidates pay immediately, before this effect runs.
  // Sequence checks prevent an earlier response replacing a newer basket price.
  // ========================================================================
  useEffect(() => {
    if (!context) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const request = ++previewSequence.current;
    setQuoteFailure(null);
    if (quote?.fingerprint === fingerprint) {
      setQuoteBusy(false);
      return;
    }
    const selection = JSON.parse(fingerprint);
    // # Format/length feedback is immediate and creates no backend traffic while
    // the optional number is incomplete. State/checksum validation stays with
    // the payment service; a locally plausible number is never proof of validity.
    if (
      selection.gstin &&
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(selection.gstin)
    ) {
      setQuoteBusy(false);
      setQuoteFailure({
        fingerprint,
        code: "INVALID_GSTIN",
        message:
          selection.gstin.length < 15
            ? "Enter all 15 characters of your GSTIN, or leave this optional field blank."
            : "This GSTIN format is invalid. Check the number, or clear it to continue without GSTIN.",
      });
      return () => controller.abort();
    }
    setQuoteBusy(true);
    const timer = setTimeout(() => {
      // # A read may time out independently of navigation cancellation. The
      // deadline abort still becomes a visible failure and clears quoteBusy;
      // only obsolete/unmounted requests are silently discarded.
      const deadline = AbortSignal.timeout(15000);
      previewCheckout(
        token,
        selection,
        AbortSignal.any([controller.signal, deadline]),
      )
        .then((value) => {
          if (
            !controller.signal.aborted &&
            live.current &&
            request === previewSequence.current
          )
            setQuote({ fingerprint, value });
        })
        .catch((error) => {
          if (
            !controller.signal.aborted &&
            live.current &&
            request === previewSequence.current
          ) {
            setQuoteFailure({
              fingerprint,
              code: error.code || "PREVIEW_FAILED",
              message: deadline.aborted
                ? "Updating your total took too long. Refresh the total to try again."
                : error.code === "INVALID_GSTIN"
                  ? "This GSTIN is invalid. Check its characters, state code and check digit, or clear the field to continue without GSTIN."
                  : error.message ||
                    "Your total could not be updated. Please try again.",
            });
          }
        })
        .finally(() => {
          if (
            !controller.signal.aborted &&
            live.current &&
            request === previewSequence.current
          )
            setQuoteBusy(false);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // # Quote/failure records are results, not request triggers. A basket change
    // or explicit retry owns this effect; fingerprints reject old result errors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, fingerprint, token, quoteRetry]);

  /** # Explicit Apply can retry a previously rejected code without changing input.
   * The previous quote is invalidated immediately; a pending or failed coupon
   * cannot leave the old amount enabled for payment.
   */
  function applyCoupon() {
    setQuote(null);
    setCoupon(couponDraft.trim());
    setQuoteRetry((value) => value + 1);
  }

  /** Validate customer details, then open a single service-created Razorpay purchase. */
  async function pay(event) {
    event.preventDefault();
    if (submitting.current || !currentQuote || quoteBusy || quoteError) return;
    if (!/^[6-9][0-9]{9}$/.test(phone)) {
      setPayError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (
      business &&
      gstin &&
      (company.trim().length < 2 || address.trim().length < 5)
    ) {
      setPayError(
        "Add your company name and billing address for the GST invoice.",
      );
      return;
    }
    submitting.current = true;
    setPayBusy(true);
    setPayError("");
    setNotice("");
    try {
      const result = await startCheckout(planId, phone, {
        token,
        basket: {
          ...JSON.parse(fingerprint),
          ...(business && gstin
            ? {
                companyName: optional(company),
                billingAddress: optional(address),
              }
            : {}),
          expectedTotal: Math.round(currentQuote.totalPayable * 100),
        },
      });
      if (live.current && result.status === "dismissed")
        setNotice(
          "Payment window closed. Your selection is saved here; you can continue when ready.",
        );
    } catch (error) {
      if (live.current) {
        setPayError(error.message);
        if (error.code === "PRICE_CHANGED") {
          // # Explicitly invalidate the old quote; refreshing is read-only and
          // must never silently replay the uncertain purchase creation request.
          setQuote(null);
          setQuoteRetry((value) => value + 1);
          setNotice(
            "Pricing changed. Review the updated total before continuing; your selections have been kept.",
          );
        }
      }
    } finally {
      submitting.current = false;
      if (live.current) setPayBusy(false);
    }
  }

  const payable =
    Number.isFinite(currentQuote?.totalPayable) &&
    currentQuote.totalPayable > 0;
  const disabled = payBusy || quoteBusy || !payable || Boolean(quoteError);
  const tax = currentQuote?.taxBreakdown;
  const price = (value) => money(value, currency);
  return (
    <div className={s.shell} data-theme={theme}>
      <header className={s.header}>
        <Link href="/settings" className={s.brand}>
          simpleads<span>.</span>
          <small>CHECKOUT</small>
        </Link>
        <div className={s.headerActions}>
          <span>
            <LockKeyhole size={13} /> Private & secure
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>
      <main className={s.main}>
        <Link href="/settings" className={s.back}>
          <ArrowLeft size={15} /> Back to billing
        </Link>
        {loading ? (
          <div className={s.empty}>
            <Loader2 className={s.spin} />
            <h1>Preparing your checkout</h1>
            <p>Finding your plan and available extras.</p>
          </div>
        ) : loadError ? (
          <div className={s.empty}>
            <ShieldCheck size={32} />
            <h1>Let’s get you back on track.</h1>
            <p role="alert">{loadError}</p>
            <button
              className={s.primary}
              onClick={() => setReload((v) => v + 1)}
            >
              Try again
            </button>
            <Link href="/?login=true">Sign in</Link>
          </div>
        ) : (
          <>
            <div className={s.intro}>
              <span className={s.eyebrow}>
                <Sparkles size={14} /> YOUR NEXT CHAPTER
              </span>
              <h1>
                A little more possibility.
                <br />
                <em>Made yours.</em>
              </h1>
              <p>
                Your plan, a few optional extras, and a clear view of every
                charge.
              </p>
            </div>
            <form onSubmit={pay} className={s.layout}>
              <div className={s.content}>
                <section className={s.planCard} aria-labelledby="plan-heading">
                  <div className={s.planIcon}>
                    <Layers3 size={30} strokeWidth={1.3} />
                  </div>
                  <div>
                    <span className={s.eyebrow}>01 / YOUR FOUNDATION</span>
                    <h2 id="plan-heading">{plan?.name}</h2>
                    <p>
                      {plan?.description ||
                        "Your selected Simpleads plan, ready for your next insight."}
                    </p>
                    <div className={s.planFacts}>
                      <span>{cadence(plan)}</span>
                      {Number.isFinite(
                        plan?.creditsPerCycle || plan?.creditsAllocated,
                      ) && (
                        <span>
                          {(
                            plan.creditsPerCycle || plan.creditsAllocated
                          ).toLocaleString()}{" "}
                          credits{recurring ? " per cycle" : ""}
                        </span>
                      )}
                    </div>
                  </div>
                  <strong>{price(plan?.amount)}</strong>
                </section>
                {recurring && (
                  <div className={s.warning}>
                    If you are switching from an existing paid plan or pass, its
                    remaining credits will be replaced; they do not carry
                    forward.
                  </div>
                )}
                {context?.upsellAllowed && (
                  <section
                    className={s.extras}
                    aria-labelledby="extras-heading"
                  >
                    <div className={s.sectionHead}>
                      <div>
                        <span className={s.eyebrow}>02 / A LITTLE EXTRA</span>
                        <h2 id="extras-heading">
                          Small additions.
                          <br />
                          <span>Bigger possibilities.</span>
                        </h2>
                      </div>
                      <span className={s.optional}>Entirely optional</span>
                    </div>
                    <p className={s.sectionDescription}>
                      Add digital resources at their checkout price. One payment
                      today, yours to access from your downloads.
                    </p>
                    <BundleSelector
                      bundles={bundles}
                      value={bundle}
                      onChange={setBundle}
                      owned={owned}
                      currency={currency}
                      price={price}
                      disabled={payBusy}
                    />
                    {!bundles.length && (
                      <p className={s.muted}>
                        There are no optional bundles available for this plan
                        right now.
                      </p>
                    )}
                    {currentQuote?.alreadyOwnedSelectedProductIds?.length >
                      0 && (
                      <p className={s.warning}>
                        This bundle includes resources you already own. Review
                        the product badges before paying; the full bundle price
                        still applies.
                      </p>
                    )}
                  </section>
                )}
                <section
                  className={s.details}
                  aria-labelledby="details-heading"
                >
                  <span className={s.eyebrow}>
                    {context?.upsellAllowed ? "03" : "02"} / THE DETAILS
                  </span>
                  <h2 id="details-heading">Make it official.</h2>
                  <fieldset disabled={payBusy}>
                    <label className={s.field}>
                      Mobile number
                      <div className={s.phone}>
                        <span>+91</span>
                        <input
                          required
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-national"
                          maxLength={10}
                          pattern="[6-9][0-9]{9}"
                          placeholder="10-digit mobile number"
                          value={phone}
                          onChange={(event) =>
                            setPhone(
                              event.target.value
                                .replace(/\D/g, "")
                                .slice(0, 10),
                            )
                          }
                        />
                      </div>
                      <small>
                        Used for your payment and mandate. Indian mobile numbers
                        only.
                      </small>
                    </label>
                    {currency === "INR" && (
                      <>
                        <button
                          className={s.businessToggle}
                          type="button"
                          aria-expanded={business}
                          onClick={() => setBusiness((value) => !value)}
                        >
                          <span>Buying for your business? Add GST details</span>
                          <ChevronDown
                            size={16}
                            style={{
                              transform: business ? "rotate(180deg)" : "none",
                            }}
                          />
                        </button>
                        {business && (
                          <div className={s.businessFields}>
                            <label className={s.field}>
                              GSTIN <span className={s.muted}>(optional)</span>
                              <input
                                id="checkout-gstin"
                                aria-invalid={Boolean(gstinError)}
                                aria-describedby={
                                  gstinError
                                    ? "checkout-gstin-error"
                                    : undefined
                                }
                                maxLength={15}
                                autoComplete="off"
                                value={gstin}
                                onChange={(event) =>
                                  setGstin(
                                    event.target.value
                                      .toUpperCase()
                                      .replace(/[^A-Z0-9]/g, ""),
                                  )
                                }
                                placeholder="Your 15-character GSTIN"
                              />
                              {gstinError && (
                                <span
                                  className={s.fieldError}
                                  id="checkout-gstin-error"
                                  role="alert"
                                >
                                  {gstinError}
                                </span>
                              )}
                            </label>
                            <label className={s.field}>
                              Company name{gstin && " *"}
                              <input
                                required={Boolean(gstin)}
                                minLength={2}
                                maxLength={200}
                                autoComplete="organization"
                                value={company}
                                onChange={(event) =>
                                  setCompany(event.target.value)
                                }
                              />
                            </label>
                            <label className={s.field}>
                              Billing address{gstin && " *"}
                              <textarea
                                required={Boolean(gstin)}
                                minLength={5}
                                maxLength={1000}
                                autoComplete="street-address"
                                rows={3}
                                value={address}
                                onChange={(event) =>
                                  setAddress(event.target.value)
                                }
                              />
                            </label>
                            <p className={s.muted}>
                              GST is included in the price. Adding GSTIN puts
                              your business details on the tax invoice; it does
                              not change what you pay.
                            </p>
                          </div>
                        )}
                      </>
                    )}
                  </fieldset>
                </section>
              </div>
              <aside className={s.summary} aria-labelledby="summary-heading">
                <div className={s.summaryTop}>
                  <span className={s.eyebrow}>ALL TOGETHER NOW</span>
                  <ShieldCheck size={21} />
                </div>
                <h2 id="summary-heading">Your next move.</h2>
                <div className={s.summaryPlan}>
                  <div className={s.miniIcon}>
                    <Layers3 size={21} />
                  </div>
                  <div>
                    <strong>{plan?.name}</strong>
                    <span>{cadence(plan)}</span>
                  </div>
                </div>
                <div className={s.coupon}>
                  <label htmlFor="checkout-coupon">
                    <Tag size={14} /> Have a coupon?
                  </label>
                  <div>
                    <input
                      id="checkout-coupon"
                      value={couponDraft}
                      maxLength={100}
                      disabled={payBusy}
                      placeholder="Enter code"
                      onChange={(event) =>
                        setCouponDraft(event.target.value.toUpperCase())
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          applyCoupon();
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={payBusy || !couponDraft.trim()}
                      onClick={applyCoupon}
                    >
                      Apply
                    </button>
                  </div>
                  {coupon && (
                    <span className={s.applied}>
                      {coupon} ?{" "}
                      {currentQuote?.couponCode === coupon
                        ? "Applied"
                        : quoteError
                          ? "Not applied"
                          : "Checking"}
                      <button
                        type="button"
                        disabled={payBusy}
                        onClick={() => {
                          setCoupon("");
                          setCouponDraft("");
                        }}
                        aria-label="Remove coupon"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )}
                </div>
                <div
                  className={s.priceRows}
                  aria-live="polite"
                  aria-busy={quotePending}
                >
                  <div>
                    <span>Plan</span>
                    <b>
                      {price(currentQuote?.planOriginalAmount ?? plan?.amount)}
                    </b>
                  </div>
                  {currentQuote?.planDiscountAmount > 0 && (
                    <div className={s.saving}>
                      <span>Coupon savings</span>
                      <b>−{price(currentQuote.planDiscountAmount)}</b>
                    </div>
                  )}
                  <div>
                    <span>Optional resources</span>
                    <b>
                      {currentQuote
                        ? price(currentQuote.addonTotal)
                        : quoteError
                          ? unavailableLabel
                          : "Updating..."}
                    </b>
                  </div>
                </div>
                {quoteError && (
                  <div className={s.error} role="alert">
                    <p>{quoteError}</p>
                    {!gstinError && (
                      <button
                        className={s.quoteRetry}
                        type="button"
                        disabled={quoteBusy || payBusy}
                        onClick={() => {
                          setQuote(null);
                          setQuoteRetry((retry) => retry + 1);
                        }}
                      >
                        Refresh total
                      </button>
                    )}
                  </div>
                )}
                <div className={s.total}>
                  <div>
                    <span>Pay today</span>
                    <small>
                      {currency === "INR"
                        ? "GST included"
                        : "In your plan’s currency"}
                    </small>
                  </div>
                  <strong>
                    {currentQuote ? (
                      price(currentQuote.totalPayable)
                    ) : quotePending ? (
                      <Loader2
                        className={s.spin}
                        size={23}
                        aria-label="Updating total"
                      />
                    ) : (
                      <span className={s.unavailableAmount}>
                        {unavailableLabel}
                      </span>
                    )}
                  </strong>
                </div>
                {tax && (
                  <details className={s.tax}>
                    <summary>
                      Tax breakdown
                      <ChevronDown size={13} />
                    </summary>
                    <div>
                      <span>Before tax</span>
                      <b>{price(tax.baseAmount)}</b>
                    </div>
                    {tax.igstAmount > 0 ? (
                      <div>
                        <span>IGST ({tax.gstRate}%)</span>
                        <b>{price(tax.igstAmount)}</b>
                      </div>
                    ) : (
                      <>
                        {tax.cgstAmount > 0 && (
                          <div>
                            <span>CGST</span>
                            <b>{price(tax.cgstAmount)}</b>
                          </div>
                        )}
                        {tax.sgstAmount > 0 && (
                          <div>
                            <span>SGST</span>
                            <b>{price(tax.sgstAmount)}</b>
                          </div>
                        )}
                      </>
                    )}
                    <small>Included in the total above.</small>
                  </details>
                )}
                {recurring && (
                  <div className={s.renewal}>
                    <span className={s.renewalDot} />
                    <p>
                      Then{" "}
                      <strong>
                        {price(context.renewalAmount ?? plan?.amount)}
                      </strong>{" "}
                      · {cadence(plan).toLowerCase()}
                      <small>
                        Regular plan renewal. Coupons and digital resources
                        apply to today’s payment only.
                      </small>
                    </p>
                  </div>
                )}
                {payError && (
                  <p className={s.error} role="alert">
                    {payError}
                  </p>
                )}
                {notice && (
                  <p className={s.notice} role="status">
                    {notice}
                  </p>
                )}
                <button
                  type="submit"
                  className={s.primary}
                  disabled={disabled}
                  aria-busy={payBusy}
                >
                  {payBusy ? (
                    <>
                      <Loader2 className={s.spin} size={17} /> Preparing secure
                      checkout
                    </>
                  ) : (
                    <>
                      <LockKeyhole size={16} /> Continue to payment
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
                <p className={s.secure}>
                  <ShieldCheck size={13} /> Payment details stay with Razorpay.
                </p>
                <div className={s.summaryFooter}>
                  <span>ONE CLEAR TOTAL.</span>
                  <span>NO SURPRISE EXTRAS.</span>
                </div>
              </aside>
              <div className={s.mobilePay}>
                <div>
                  <span>Pay today</span>
                  <strong>
                    {currentQuote
                      ? price(currentQuote.totalPayable)
                      : quoteError
                        ? unavailableLabel
                        : "Updating..."}
                  </strong>
                </div>
                <button type="submit" disabled={disabled}>
                  {payBusy ? (
                    <Loader2 className={s.spin} size={16} />
                  ) : (
                    <LockKeyhole size={15} />
                  )}{" "}
                  Pay securely
                  <ArrowRight size={15} />
                </button>
              </div>
            </form>
            <footer className={s.footer}>
              <PackageCheck size={16} />
              <span>Your plan. Your pace. A little more Simpleads.</span>
              <Link href="/dashboard/downloads">
                Your downloads <ArrowRight size={13} />
              </Link>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}

/** # Mount account-specific checkout state under the authenticated token key.
 * Account changes unmount requests and provider UI immediately, rather than
 * allowing the prior buyer's quote to flash while a new effect starts.
 */
export default function Checkout({ planId }) {
  const { token, isInitializing } = useAuth();
  const [isDark, setIsDark] = useSessionState("renoweb-theme-dark", false);
  const theme = isDark ? "dark" : "light";
  if (isInitializing || !token)
    return (
      <main className={s.shell} data-theme={theme}>
        <div className={s.empty}>
          <ShieldCheck size={32} />
          <h1>
            {isInitializing ? "Opening your checkout" : "Sign in to continue"}
          </h1>
          <p>
            {isInitializing
              ? "Checking your account."
              : "Your plan and payment details are private."}
          </p>
          {!isInitializing && <Link href="/?login=true">Sign in</Link>}
        </div>
      </main>
    );
  return (
    <CheckoutContent
      key={`${token}:${planId}`}
      token={token}
      planId={planId}
      theme={theme}
      toggleTheme={() => setIsDark((value) => !value)}
    />
  );
}
