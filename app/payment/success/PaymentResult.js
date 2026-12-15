"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReceiptBreakdown from "./ReceiptBreakdown";
import InvoiceDownload from "@/app/components/billing/InvoiceDownload";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CircleCheck,
  Clock3,
  Copy,
  CreditCard,
  FileText,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  WalletCards,
} from "lucide-react";
import { useAuth } from "../../lib/AuthContext";
import { useSessionState } from "../../hooks/useSessionState";
import { day, money, statusLabel } from "../../components/billing/format";
import s from "./PaymentResult.module.css";

function Reference({ label, value }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timeout);
  }, [copied]);
  if (!value) return null;
  return (
    <div className={s.reference}>
      <dt>{label}</dt>
      <dd>
        <code>{value}</code>
        <button
          data-copied={copied}
          type="button"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check size={17} /> : <Copy size={17} />}
          <span className={s.srOnly} role="status">
            {copied ? "Copied" : "Copy"}
          </span>
        </button>
      </dd>
    </div>
  );
}

function interval(receipt) {
  if (receipt.billingType === "ONE_TIME") return "One-time purchase";
  const units = { YEAR: "year", MONTH: "month", WEEK: "week", DAY: "day" };
  const unit = units[receipt.intervalType];
  if (!unit) return "Recurring membership";
  const count = receipt.intervals || 1;
  return count === 1
    ? `${unit === "year" ? "Annual" : unit === "month" ? "Monthly" : `Every ${unit}`} membership`
    : `Every ${count} ${unit}s`;
}

export default function PaymentResult({
  kind,
  reference,
  paymentId,
  previewReceipt = null,
}) {
  const { token, isInitializing } = useAuth();
  const [dark, setDark] = useSessionState("renoweb-theme-dark", false);
  const [snapshot, setSnapshot] = useState(null);
  const [retry, setRetry] = useState(0);
  const storeRef = useRef(null);
  const referenceKey = `${kind}:${reference}:${paymentId}`;
  const valid =
    ["orders", "subscriptions"].includes(kind) &&
    /^[A-Za-z0-9_-]{1,200}$/.test(reference);

  useEffect(() => {
    if (previewReceipt || !token || !valid) return;
    let stopped = false;
    let attempts = 0;
    let pollTimer;
    let requestTimer;
    const controller = new AbortController();
    setSnapshot(null);

    // # Poll only the authenticated read endpoint. A delayed callback/webhook
    // # never creates a second purchase. Bound automatic polling and allow a
    // # deliberate manual refresh after the confirmation window expires.
    async function read() {
      attempts += 1;
      try {
        const query = new URLSearchParams({ kind, id: reference });
        if (paymentId) query.set("paymentId", paymentId);
        requestTimer = setTimeout(() => controller.abort(), 30000);
        const response = await fetch(`/api/billing/receipt?${query}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        clearTimeout(requestTimer);
        if (stopped) return;
        if (!response.ok)
          throw new Error(
            data.detail || "Payment confirmation is unavailable.",
          );
        setSnapshot({
          ...data,
          token,
          referenceKey,
          exhausted: attempts >= 20,
        });
        if (data.status === "pending" && attempts < 20) {
          pollTimer = setTimeout(read, attempts < 5 ? 2000 : 4000);
        }
      } catch (error) {
        clearTimeout(requestTimer);
        if (!stopped)
          setSnapshot({
            token,
            referenceKey,
            status: "error",
            error:
              error.name === "AbortError"
                ? "Confirmation is taking longer than expected. Check again shortly."
                : error.message,
          });
      }
    }
    read();
    return () => {
      // # Abort old-account requests and timers on sign-out, reference changes,
      // # or navigation. Never flash a previous account's receipt after login.
      stopped = true;
      clearTimeout(pollTimer);
      clearTimeout(requestTimer);
      controller.abort();
    };
  }, [
    token,
    kind,
    reference,
    paymentId,
    retry,
    valid,
    referenceKey,
    previewReceipt,
  ]);

  const view = previewReceipt
    ? { status: "success", receipt: previewReceipt }
    : snapshot?.token === token && snapshot?.referenceKey === referenceKey
      ? snapshot
      : null;
  const receipt = view?.receipt;
  const success = view?.status === "success";

  useEffect(() => {
    const section = storeRef.current;
    if (
      !success ||
      !section ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let entrance;
    // # Reveal when the promotion enters view instead of spending its entrance
    // # animation below the fold. Content stays visible without these browser
    // # APIs, and observers/animations are released on navigation.
    if (!window.IntersectionObserver || !section.animate) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        entrance = section.animate(
          [
            { opacity: 0, transform: "translateY(36px) scale(.985)" },
            { opacity: 1, transform: "translateY(0) scale(1)" },
          ],
          { duration: 850, easing: "cubic-bezier(.16, 1, .3, 1)" },
        );
        observer.disconnect();
      },
      { threshold: 0.12 },
    );
    observer.observe(section);
    return () => {
      observer.disconnect();
      entrance?.cancel();
    };
  }, [success]);
  const failed = view?.status === "failed";
  const error = view?.status === "error";
  const signedOut = !previewReceipt && !isInitializing && !token;
  const pending = !success && !failed && !error && !signedOut && valid;
  const title = !valid
    ? "Let’s find your payment."
    : signedOut
      ? "Your receipt is private."
      : error
        ? "Let’s check that again."
        : failed
          ? "Payment isn’t confirmed."
          : success
            ? "Your next chapter starts here."
            : "One moment. Great things ahead.";
  const subtitle = !valid
    ? "Open this page from checkout to view your purchase, or visit billing for your payment history."
    : signedOut
      ? "Sign in to the account you used at checkout to view your payment details."
      : error
        ? view.error
        : failed
          ? "This checkout has ended without a confirmed payment. Check billing before starting another purchase."
          : success
            ? "Payment confirmed. Here’s everything you need for your records."
            : view?.exhausted
              ? "Confirmation is still pending. Check again shortly—there’s no need to pay again."
              : "We’re waiting for your payment confirmation. You can safely keep this page open.";

  return (
    <div className={s.shell} data-theme={dark ? "dark" : "light"}>
      {previewReceipt && (
        <div className={s.previewBanner} role="note">
          <strong>DESIGN PREVIEW</strong> Sample data only. No payment was made.
        </div>
      )}
      <header className={s.topbar}>
        <Link href="/dashboard" className={s.brand}>
          simpleads<span>®</span>
        </Link>
        <span className={s.headerLabel}>YOUR PAYMENT</span>
        <nav aria-label="Payment navigation">
          <Link href="/settings">
            <ArrowLeft size={16} />
            <span>Back to billing</span>
          </Link>
          <button
            type="button"
            className={s.themeButton}
            onClick={() => setDark((value) => !value)}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
        </nav>
      </header>

      <main className={s.main}>
        <section
          key={success ? "confirmed" : "waiting"}
          className={s.hero}
          aria-labelledby="payment-title"
        >
          {success && (
            <div className={s.celebration} aria-hidden="true">
              {Array.from({ length: 16 }, (_, index) => (
                <i
                  key={index}
                  style={{
                    "--x": `${Math.round(Math.cos((index * Math.PI) / 8) * (100 + (index % 3) * 35))}px`,
                    "--y": `${Math.round(Math.sin((index * Math.PI) / 8) * 90 - 20)}px`,
                    "--turn": `${index * 47}deg`,
                    "--delay": `${(index % 4) * 45}ms`,
                    "--confetti": ["#308fef", "#e4b758", "#6fb79c", "#93c8e1"][
                      index % 4
                    ],
                  }}
                />
              ))}
            </div>
          )}
          <div
            className={`${s.seal} ${success ? s.confirmed : ""}`}
            aria-hidden="true"
          >
            {success ? (
              <Check size={36} strokeWidth={2.6} />
            ) : pending ? (
              <LoaderCircle size={32} className={s.spin} />
            ) : (
              <CreditCard size={30} />
            )}
          </div>
          <p className={s.eyebrow}>
            {success ? "A GOOD MOVE, CONFIRMED" : "YOUR NEXT STEP"}
          </p>
          <h1 id="payment-title">{title}</h1>
          <p className={s.subtitle} role="status" aria-live="polite">
            {subtitle}
          </p>
          {(!valid || signedOut || failed || error || view?.exhausted) && (
            <div className={s.heroActions}>
              {valid && token && (
                <button
                  type="button"
                  className={s.secondary}
                  onClick={() => setRetry((value) => value + 1)}
                >
                  <RefreshCw size={16} /> Check payment again
                </button>
              )}
              <Link className={s.primary} href={signedOut ? "/" : "/settings"}>
                {signedOut ? "Sign in" : "View billing"}
                <ArrowRight size={17} />
              </Link>
            </div>
          )}
        </section>

        {receipt && (
          <div className={s.receiptGrid}>
            <section className={s.receiptCard} aria-labelledby="receipt-title">
              <div className={s.cardHeading}>
                <span>
                  <FileText size={19} /> YOUR RECEIPT
                </span>
                <span className={success ? s.paidBadge : s.pendingBadge}>
                  {success ? <CircleCheck size={14} /> : <Clock3 size={14} />}
                  {success
                    ? "Paid"
                    : failed
                      ? "Not confirmed"
                      : "Awaiting confirmation"}
                </span>
              </div>
              <div className={s.purchase}>
                <div>
                  <p className={s.eyebrow}>{interval(receipt)}</p>
                  <h2 id="receipt-title">{receipt.planName}</h2>
                </div>
                <div className={s.amount}>
                  {money(
                    success ? receipt.amountPaid : receipt.expectedAmount,
                    receipt.currency,
                  )}
                  <span>
                    {success
                      ? "Amount paid"
                      : "Checkout amount · not confirmed"}
                  </span>
                </div>
              </div>
              <dl className={s.facts}>
                <div>
                  <dt>Payment date</dt>
                  <dd>
                    {receipt.paidAt
                      ? day(receipt.paidAt, {
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "Awaiting confirmation"}
                  </dd>
                </div>
                <div>
                  <dt>Payment gateway</dt>
                  <dd>Razorpay</dd>
                </div>
                {receipt.paymentMethod && (
                  <div>
                    <dt>Payment method</dt>
                    <dd>{receipt.paymentMethod}</dd>
                  </div>
                )}
                {receipt.periodStart && (
                  <div>
                    <dt>Current membership period</dt>
                    <dd>
                      {day(receipt.periodStart)}
                      {receipt.periodEnd ? ` – ${day(receipt.periodEnd)}` : ""}
                    </dd>
                  </div>
                )}
                {receipt.credits !== null && (
                  <div>
                    <dt>
                      {kind === "subscriptions"
                        ? "Credits per cycle"
                        : "Plan credits"}
                    </dt>
                    <dd>
                      {receipt.credits.toLocaleString("en")} credits
                      <span className={s.factNote}>
                        Plan allocation; delivery is separate.
                      </span>
                    </dd>
                  </div>
                )}
              </dl>
              {/* # Invoice snapshots apply only to a verified payment, never a pending checkout. */}
              {success && (
                <ReceiptBreakdown
                  invoice={receipt.invoice}
                  currency={receipt.currency}
                />
              )}
              <dl className={s.references}>
                <Reference
                  label="Razorpay payment ID"
                  value={receipt.razorpayPaymentId}
                />
                {!receipt.razorpayPaymentId && (
                  <Reference
                    label="Transaction reference"
                    value={receipt.transactionReference}
                  />
                )}
                <Reference
                  label={
                    kind === "subscriptions"
                      ? "Razorpay subscription ID"
                      : "Razorpay order ID"
                  }
                  value={receipt.providerReference}
                />
                <Reference
                  label="Purchase reference"
                  value={receipt.reference}
                />
                <Reference label="Plan ID" value={receipt.planId} />
              </dl>
              {/* # Same backend quota and frontend guards as payment history. */}
              {success && !previewReceipt && receipt.transactionReference && (
                <InvoiceDownload
                  paymentReference={receipt.transactionReference}
                />
              )}
              <p className={s.receiptFoot}>
                <LockKeyhole size={15} /> Visible only to your account. Keep
                these references for support.
              </p>
            </section>

            <aside className={s.nextCard} aria-labelledby="next-title">
              <span className={s.eyebrow}>THE NEXT STEP</span>
              <h2 id="next-title">
                Less admin.
                <br />
                More momentum<span>.</span>
              </h2>
              <ol className={s.steps}>
                <li>
                  <span className={success ? s.stepDone : s.stepIcon}>
                    {success ? <Check size={17} /> : <Clock3 size={17} />}
                  </span>
                  <div>
                    <h3>
                      {success
                        ? "Payment confirmed"
                        : "Confirming your payment"}
                    </h3>
                    <p>
                      {success
                        ? "Your purchase is recorded securely."
                        : "Waiting for the payment service to confirm."}
                    </p>
                  </div>
                </li>
                <li>
                  <span className={s.stepIcon}>
                    <ShieldCheck size={17} />
                  </span>
                  <div>
                    <h3>
                      {kind === "subscriptions"
                        ? "Your membership"
                        : "Your purchase"}
                    </h3>
                    <p>
                      {statusLabel(receipt.membershipStatus)}
                      {receipt.periodEnd
                        ? ` · through ${day(receipt.periodEnd)}`
                        : ""}
                    </p>
                  </div>
                </li>
                <li>
                  <span className={s.stepIcon}>
                    <WalletCards size={17} />
                  </span>
                  <div>
                    <h3>Credits & your workspace</h3>
                    <p>
                      Credit delivery runs separately from payment. Your
                      dashboard shows your latest balance.
                    </p>
                  </div>
                </li>
              </ol>
              <Link href="/dashboard" className={s.primary}>
                Go to dashboard
                <ArrowRight size={18} />
              </Link>
              <Link href="/dashboard/downloads" className={s.textLink}>
                Your purchased resources <ArrowUpRight size={15} />
              </Link>
              <Link href="/settings" className={s.textLink}>
                View billing & transactions
                <ArrowUpRight size={15} />
              </Link>
            </aside>
          </div>
        )}

        {success && (
          <section
            ref={storeRef}
            className={s.store}
            aria-labelledby="store-title"
          >
            <div className={s.storeCopy}>
              <span className={s.storeKicker}>
                <Sparkles size={16} /> KEEP YOUR MOMENTUM
              </span>
              <h2 id="store-title">
                You’ve got the tools.
                <br />
                Now sharpen your <em>edge.</em>
              </h2>
              <p>
                Great tools open doors. The right knowledge helps you walk
                through them. Explore free guides and premium resources built to
                help you learn, build, and grow.
              </p>
              {/* # Placeholder requested by the user. No purchase, tracking, or
                receipt data is passed to this external destination. */}
              <a
                href="https://example.com/renoweb-store"
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className={s.storeButton}
              >
                Explore Renoweb Store
                <ArrowUpRight size={19} />
                <span className={s.srOnly}>
                  {" "}
                  (preview link, opens a new tab)
                </span>
              </a>
              <span className={s.storeNote}>
                Free inspiration. Deeper learning. Your next advantage.
              </span>
            </div>
            <div className={s.resourceStack} aria-hidden="true">
              <div className={s.resourceBack}>
                <Layers3 size={26} />
                <span>BUILD BETTER</span>
                <strong>
                  Ideas into
                  <br />
                  action.
                </strong>
              </div>
              <div className={s.resourceFront}>
                <div>
                  <BookOpen size={27} />
                  <span>
                    RENOWEB
                    <br />
                    STORE
                  </span>
                </div>
                <p>
                  THE GROWTH
                  <br />
                  COLLECTION
                </p>
                <strong>
                  Small insights.
                  <br />
                  Bigger possibilities.
                </strong>
                <footer>
                  GUIDES · RESOURCES · PLAYBOOKS
                  <ArrowUpRight size={20} />
                </footer>
              </div>
              <span className={s.resourceSticker}>
                A little learning.
                <br />A lot of potential.
              </span>
            </div>
          </section>
        )}
        <footer className={s.footer}>
          <ShieldCheck size={16} />
          <span>
            Payments handled by Razorpay. Your card details stay with the
            gateway.
          </span>
          <span>Simpleads · by Renoweb</span>
        </footer>
      </main>
    </div>
  );
}
