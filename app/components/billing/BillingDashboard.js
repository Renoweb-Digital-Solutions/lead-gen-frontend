"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  CreditCard,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Moon,
  Sun,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "../../lib/AuthContext";
import {
  getBillingDashboard,
  getBillingTransactions,
} from "../../settings/actions";
import {
  AccountCard,
  Notice,
  PlanGallery,
  SubscriptionCard,
  SummaryStrip,
  TransactionHistory,
} from "./BillingPanels";
import { cadence, day, money, statusLabel, statusTone } from "./format";
import s from "./Billing.module.css";
import AccountMenu from "../AccountMenu";
import { useSessionState } from "../../hooks/useSessionState";

function paymentResultUrl(receipt, paymentId) {
  // # References select an authenticated receipt; no amount, signature, user
  // # identity or success flag from the SDK is trusted or put into the URL.
  const query = new URLSearchParams({ kind: receipt.kind, id: receipt.id });
  if (/^pay_[A-Za-z0-9]{1,100}$/.test(paymentId || "")) {
    query.set("paymentId", paymentId);
  }
  return `/payment/success?${query}`;
}

function Dialog({
  open,
  onDismiss,
  locked = false,
  label,
  children,
  dialogRef,
}) {
  const ownRef = useRef(null);
  const ref = dialogRef || ownRef;
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  // # Native dialogs provide focus trapping, escape handling, and inert background.
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !locked) onDismiss();
      }}
    >
      <div className={s.dialogBody}>
        <button
          type="button"
          className={s.dialogClose}
          disabled={locked}
          onClick={onDismiss}
          aria-label="Close dialog"
        >
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  );
}

export default function BillingDashboard() {
  const { token, isInitializing } = useAuth();
  // # Reuse the dashboard/profile preference and its same-tab change event.
  // # Scope data-theme to this page; never mutate document/global theme state.
  const [isDark, setIsDark] = useSessionState("renoweb-theme-dark", false);
  const router = useRouter();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [phone, setPhone] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [sdkReady, setSdkReady] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const checkoutInFlight = useRef(false);
  const historyRequest = useRef(0);
  const checkoutDialog = useRef(null);
  const gatewayCheckout = useRef(null);
  const finishCheckout = useRef(null);
  const pendingCheckout = useRef(null);
  const activeCheckoutToken = useRef(token);

  useEffect(() => {
    activeCheckoutToken.current = token;
    pendingCheckout.current = null;
    return () => {
      // # Closing/switching accounts must not leave another user's gateway modal open.
      activeCheckoutToken.current = null;
      finishCheckout.current?.("dismissed");
      finishCheckout.current = null;
      gatewayCheckout.current?.close();
      gatewayCheckout.current = null;
    };
  }, [token]);

  useEffect(() => {
    // # Discard account-specific dialog/filter state when the signed session
    // # changes. A newly signed-in account must never inherit another receipt.
    setSelectedPlan(null);
    setSelectedTransaction(null);
    setPhone("");
    setQuery("");
    setSearch("");
    setStatus("all");
    setPage(1);
    setMessage("");
  }, [token]);

  useEffect(() => {
    if (!isInitializing && !token) router.replace("/");
  }, [isInitializing, token, router]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    // # One authenticated Server Action loads the catalog, membership, and ledger
    // # automatically. Late responses cannot update an account after sign-out.
    getBillingDashboard(token)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setDashboard(null);
          setError(result.error);
          return;
        }
        setDashboard({ ...result, token });
        setPhone(
          (value) =>
            value ||
            (/^[6-9][0-9]{9}$/.test(
              result.subscription.data?.current?.phone || "",
            )
              ? result.subscription.data.current.phone
              : ""),
        );
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Your billing details could not be loaded. Please refresh to try again.",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, refreshKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const request = ++historyRequest.current;
    if (!dashboard || dashboard.token !== token) {
      setHistory(null);
      return;
    }
    if (!search && status === "all" && page === 1) {
      setHistory(dashboard.history);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    // # Search and pagination are server-side. Never filter a partial page and
    // # present it as the user's complete history or calculate totals from it.
    getBillingTransactions(token, { page, query: search, status })
      .then((result) => {
        if (request !== historyRequest.current) return;
        if (result.ok && page > result.data.pages) {
          setPage(result.data.pages);
          return;
        }
        setHistory(
          result.ok
            ? { data: result.data, error: null }
            : { data: null, error: result.error },
        );
      })
      .catch(() => {
        if (request === historyRequest.current)
          setHistory({
            data: null,
            error: "Payment history could not be loaded.",
          });
      })
      .finally(() => {
        if (request === historyRequest.current) setHistoryLoading(false);
      });
  }, [dashboard, token, page, search, status]);

  useEffect(() => {
    // # Existing hosted checkouts may still return to the old settings URL.
    // # Forward them to the same verified result page used by new purchases.
    const query = new URLSearchParams(window.location.search);
    const id = query.get("sub_id") || query.get("order_id");
    if (/^[A-Za-z0-9_-]{1,200}$/.test(id || "")) {
      router.replace(
        paymentResultUrl({
          kind: query.has("sub_id") ? "subscriptions" : "orders",
          id,
        }),
      );
    }
  }, [router]);

  const currentDashboard = dashboard?.token === token ? dashboard : null;
  const current = currentDashboard?.subscription?.data?.current;
  const unavailable = error ? { data: null, error } : null;

  function choosePlan(plan) {
    setCheckoutError("");
    setSelectedPlan(plan);
  }

  async function paymentState(receipt, accountToken) {
    const response = await fetch(
      `/api/billing?${new URLSearchParams({ action: "status", kind: receipt.kind, id: receipt.id })}`,
      {
        headers: { Authorization: `Bearer ${accountToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(25000),
      },
    );
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.detail || "Payment status could not be confirmed.");
    return data;
  }

  async function checkout(event) {
    event.preventDefault();
    if (checkoutInFlight.current || !selectedPlan) return;
    if (!/^[6-9][0-9]{9}$/.test(phone)) {
      setCheckoutError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!sdkReady || !window.Razorpay) {
      setCheckoutError(
        "Razorpay checkout is still loading. Please try again shortly.",
      );
      return;
    }
    checkoutInFlight.current = true;
    setCheckoutBusy(true);
    setCheckoutError("");
    const accountToken = token;
    const chosenPlan = selectedPlan;
    const fingerprint = `${accountToken}:${chosenPlan.id}:${phone}`;
    let receipt;
    try {
      // # Reuse a server-created reference when the same checkout was dismissed.
      // # Retrying the gateway modal must not create another pending subscription.
      receipt =
        pendingCheckout.current?.fingerprint === fingerprint
          ? pendingCheckout.current.receipt
          : null;
      if (receipt) {
        const currentState = await paymentState(receipt, accountToken);
        if (activeCheckoutToken.current !== accountToken) return;
        if (currentState.paymentConfirmed) {
          pendingCheckout.current = null;
          setSelectedPlan(null);
          router.push(paymentResultUrl(receipt));
          return;
        }
        if (
          ["FAILED", "EXPIRED", "CANCELLED", "COMPLETED"].includes(
            currentState.status,
          )
        ) {
          pendingCheckout.current = null;
          throw new Error(
            "This checkout has ended. Refresh your plans before starting another checkout.",
          );
        }
        if (pendingCheckout.current?.reported) {
          setSelectedPlan(null);
          router.push(paymentResultUrl(receipt));
          return;
        }
      } else {
        const response = await fetch("/api/billing", {
          method: "POST",
          cache: "no-store",
          signal: AbortSignal.timeout(60000),
          headers: {
            Authorization: `Bearer ${accountToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ planId: chosenPlan.id, phone }),
        });
        receipt = await response.json();
        if (!response.ok)
          throw new Error(receipt.detail || "Checkout could not be created.");
      }
      if (activeCheckoutToken.current !== accountToken) return;
      if (
        receipt.gateway !== "RAZORPAY" ||
        !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(receipt.key || "") ||
        !["orders", "subscriptions"].includes(receipt.kind) ||
        !/^(order|sub)_[A-Za-z0-9]+$/.test(receipt.providerId || "")
      )
        throw new Error(
          "The server returned an invalid Razorpay checkout reference. Refresh billing before retrying.",
        );
      pendingCheckout.current = { fingerprint, receipt };
      const url = new URL(window.location.href);
      url.searchParams.delete("order_id");
      url.searchParams.delete("sub_id");
      window.history.replaceState(window.history.state, "", url.toString());
      // # Native <dialog> uses the browser top layer. Close it before opening
      // # Razorpay's iframe so the payment modal remains visible and interactive.
      checkoutDialog.current?.close();
      setSelectedPlan(null);
      let reportedPaymentId;
      const outcome = await new Promise((resolve, reject) => {
        let finished = false;
        let paymentFailed = false;
        const finish = (value) => {
          if (!finished) {
            finished = true;
            resolve(value);
          }
        };
        finishCheckout.current = finish;
        const instance = new window.Razorpay({
          key: receipt.key,
          name: "Simpleads",
          description: receipt.description,
          ...(receipt.kind === "subscriptions"
            ? { subscription_id: receipt.providerId }
            : {
                order_id: receipt.providerId,
                amount: receipt.amount,
                currency: receipt.currency,
              }),
          prefill: receipt.prefill,
          theme: { color: "#1e61ed" },
          // # This callback is only a prompt to read server state, never proof of payment.
          handler: (response) => {
            reportedPaymentId = response?.razorpay_payment_id;
            finish("reported");
          },
          modal: {
            ondismiss: () => finish(paymentFailed ? "failed" : "dismissed"),
          },
        });
        instance.on("payment.failed", () => {
          paymentFailed = true;
        });
        gatewayCheckout.current = instance;
        try {
          instance.open();
        } catch (error) {
          reject(error);
        }
      });
      gatewayCheckout.current = null;
      finishCheckout.current = null;
      if (activeCheckoutToken.current !== accountToken) return;
      if (outcome !== "reported") {
        setMessage(
          outcome === "failed"
            ? "The payment attempt did not complete. Refresh billing before retrying."
            : "Checkout closed. No payment has been confirmed here; refresh billing if you completed a payment.",
        );
        setRefreshKey((value) => value + 1);
        return;
      }
      // # Keep the receipt after a gateway callback until server confirmation.
      // # A delayed webhook/status timeout must not turn a retry into a second charge.
      pendingCheckout.current = { fingerprint, receipt, reported: true };
      // # The result page owns bounded read-only polling, including webhook
      // # delays. Navigation itself must never be interpreted as a paid receipt.
      router.push(paymentResultUrl(receipt, reportedPaymentId));
    } catch (error) {
      if (activeCheckoutToken.current === accountToken) {
        if (gatewayCheckout.current) {
          gatewayCheckout.current.close();
          gatewayCheckout.current = null;
        }
        setSelectedPlan(chosenPlan);
        setCheckoutError(
          error.message ||
            "Checkout could not be opened. Refresh billing before retrying.",
        );
      }
    } finally {
      finishCheckout.current = null;
      checkoutInFlight.current = false;
      if (activeCheckoutToken.current === accountToken) setCheckoutBusy(false);
    }
  }

  async function copyReference() {
    try {
      await navigator.clipboard.writeText(
        selectedTransaction.paymentId ||
          selectedTransaction.subscriptionId ||
          selectedTransaction.orderId ||
          selectedTransaction.id,
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (isInitializing || !token)
    return (
      <main className={s.authLoading} data-theme={isDark ? "dark" : "light"}>
        <span className={s.loadingMark}>
          <CreditCard size={24} />
        </span>
        <p>Opening your billing space…</p>
      </main>
    );

  return (
    <div className={s.shell} data-theme={isDark ? "dark" : "light"}>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        onReady={() => setSdkReady(true)}
        onError={() =>
          setMessage(
            "Razorpay checkout could not load. You can still view your billing details.",
          )
        }
      />
      <header className={s.topbar}>
        <Link href="/dashboard" className={s.brand}>
          simpleads<span>®</span>
        </Link>
        <span className={s.topbarDivider} />
        <span className={s.workspaceLabel}>YOUR WORKSPACE</span>
        <nav>
          <Link href="/dashboard">
            <ArrowLeft size={14} />
            Dashboard
          </Link>
          <button
            type="button"
            className={s.themeToggle}
            onClick={() => setIsDark((value) => !value)}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={isDark}
            title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
            <span>{isDark ? "Light" : "Dark"}</span>
          </button>
          <AccountMenu />
        </nav>
      </header>
      <main className={s.main}>
        <div className={s.pageHeading}>
          <div>
            <span className={s.sectionKicker}>
              WORKSPACE SETTINGS / BILLING
            </span>
            <h1>
              Billing & <span>subscriptions</span>
            </h1>
            <p>
              Manage your subscription, explore plans, and track your payments
              from one place.
            </p>
          </div>
          <div className={s.pageTools}>
            <span className={s.privateBadge}>
              <LockKeyhole size={13} />
              SECURE BILLING WORKSPACE
            </span>
            <button
              className={s.refreshButton}
              onClick={() => setRefreshKey((value) => value + 1)}
              disabled={loading}
              aria-label="Refresh billing details"
            >
              <RefreshCw size={15} className={loading ? s.spin : ""} />
              Refresh details
            </button>
            {currentDashboard?.loadedAt && (
              <small>
                Updated{" "}
                {new Intl.DateTimeFormat("en", {
                  hour: "numeric",
                  minute: "2-digit",
                }).format(new Date(currentDashboard.loadedAt))}
              </small>
            )}
          </div>
        </div>
        <nav className={s.sectionNav} aria-label="Billing sections">
          <a href="#membership" className={s.sectionNavActive}>
            Membership <span>01</span>
          </a>
          <a href="#plans">
            Available plans <span>02</span>
          </a>
          <a href="#history">
            Transactions <span>03</span>
          </a>
        </nav>
        {message && <Notice>{message}</Notice>}
        {error && <Notice error>{error}</Notice>}
        <div id="membership" className={s.membershipGrid}>
          <SubscriptionCard
            onViewPending={() => {
              setStatus("pending");
              setPage(1);
            }}
            loading={loading}
            section={currentDashboard?.subscription || unavailable}
          />
          <AccountCard
            pending={currentDashboard?.subscription?.data?.pending}
            loading={loading}
            account={currentDashboard?.account}
            current={current}
          />
        </div>
        <SummaryStrip
          loading={loading}
          history={currentDashboard?.history}
          current={current}
        />
        <PlanGallery
          loading={loading}
          section={currentDashboard?.catalog || unavailable}
          current={current}
          onChoose={choosePlan}
          busy={checkoutBusy}
        />
        <TransactionHistory
          loading={loading || historyLoading}
          section={history || unavailable}
          query={query}
          onQuery={setQuery}
          status={status}
          onStatus={(value) => {
            setStatus(value);
            setPage(1);
          }}
          page={page}
          onPage={setPage}
          onSelect={(transaction) => {
            setSelectedTransaction(transaction);
            setCopied(false);
          }}
        />
        <footer className={s.footer}>
          <span>SimpleAds ? Account & billing</span>
          <span>
            <ShieldCheck size={13} />
            Payments by Razorpay
            <span className={s.footerDot} />
            <a
              href="https://db-ip.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              IP Geolocation by DB-IP
            </a>
          </span>
        </footer>
      </main>
      <Dialog
        dialogRef={checkoutDialog}
        open={!!selectedPlan}
        onDismiss={() => setSelectedPlan(null)}
        locked={checkoutBusy}
        label="Continue to secure checkout"
      >
        {selectedPlan && (
          <>
            <span className={s.dialogIcon}>
              <CreditCard size={23} />
            </span>
            <span className={s.sectionKicker}>PLAN CHECKOUT</span>
            <h2>Confirm your plan.</h2>
            <p className={s.dialogIntro}>
              You’re choosing {selectedPlan.name}.
            </p>
            <div className={s.checkoutRecap}>
              <span>
                {selectedPlan.billingType === "ONE_TIME"
                  ? "One-time pass"
                  : "Recurring membership"}
              </span>
              <strong>
                {money(selectedPlan.amount, selectedPlan.currency)}
                <small>{cadence(selectedPlan)}</small>
              </strong>
            </div>
            {current &&
              !current.isFree &&
              current.planId !== selectedPlan.id && (
                <Notice>
                  Changing plans replaces your current plan and unused credits
                  after payment confirmation.
                </Notice>
              )}
            <form onSubmit={checkout}>
              <label className={s.phoneLabel} htmlFor="billing-phone">
                Mobile number<span>Required by the payment gateway</span>
              </label>
              <div className={s.phoneField}>
                <span>+91</span>
                <input
                  id="billing-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  value={phone}
                  onChange={(event) =>
                    setPhone(event.target.value.replace(/\D/g, ""))
                  }
                  placeholder="10-digit mobile number"
                  required
                  disabled={checkoutBusy}
                />
              </div>
              {checkoutError && <Notice error>{checkoutError}</Notice>}
              <button
                type="submit"
                className={s.checkoutButton}
                disabled={checkoutBusy || !sdkReady}
              >
                {checkoutBusy ? (
                  <>
                    <LoaderCircle size={17} className={s.spin} />
                    Opening secure checkout…
                  </>
                ) : (
                  <>
                    Continue to payment <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>
            <p className={s.secureNote}>
              <LockKeyhole size={13} />
              Your payment details are entered securely on Razorpay.
            </p>
          </>
        )}
      </Dialog>
      <Dialog
        open={!!selectedTransaction}
        onDismiss={() => setSelectedTransaction(null)}
        label={
          selectedTransaction?.isCheckout
            ? "Checkout details"
            : "Transaction details"
        }
      >
        {selectedTransaction && (
          <>
            <span className={s.dialogIcon}>
              <ArrowUpRight size={23} />
            </span>
            <span className={s.sectionKicker}>
              {selectedTransaction.isCheckout
                ? "UNPAID CHECKOUT"
                : "TRANSACTION RECORD"}
            </span>
            <h2>
              {selectedTransaction.isCheckout
                ? "Checkout details."
                : "Payment details."}
            </h2>
            <div className={s.receiptAmount}>
              {money(selectedTransaction.amount, selectedTransaction.currency)}
            </div>
            <span
              className={`${s.status} ${s[statusTone(selectedTransaction.status)]}`}
            >
              <i />
              {statusLabel(selectedTransaction.status)}
            </span>
            <dl className={s.receiptDetails}>
              <div>
                <dt>Recorded on</dt>
                <dd>{day(selectedTransaction.createdAt)}</dd>
              </div>
              <div>
                <dt>Payment method</dt>
                <dd>{selectedTransaction.method}</dd>
              </div>
              <div>
                <dt>Transaction type</dt>
                <dd>{statusLabel(selectedTransaction.type)}</dd>
              </div>
              <div>
                <dt>Plan reference</dt>
                <dd>{selectedTransaction.planId || "Not recorded"}</dd>
              </div>
              <div>
                <dt>
                  {selectedTransaction.subscriptionId
                    ? "Membership reference"
                    : "Order reference"}
                </dt>
                <dd>
                  {selectedTransaction.subscriptionId ||
                    selectedTransaction.orderId ||
                    "Not recorded"}
                </dd>
              </div>
              <div>
                <dt>
                  {selectedTransaction.isCheckout
                    ? "Checkout reference"
                    : "Payment reference"}
                </dt>
                <dd>
                  {selectedTransaction.paymentId ||
                    selectedTransaction.subscriptionId ||
                    selectedTransaction.orderId ||
                    selectedTransaction.id}
                </dd>
              </div>
            </dl>
            <button className={s.copyButton} onClick={copyReference}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied
                ? "Reference copied"
                : selectedTransaction.isCheckout
                  ? "Copy checkout reference"
                  : "Copy payment reference"}
            </button>
            <p className={s.receiptNote}>
              {selectedTransaction.isCheckout
                ? "This is an unpaid checkout attempt, not a successful payment or an active subscription."
                : "This is a payment record, not a tax invoice."}
              {selectedTransaction.amount === 0
                ? " A zero-value record may represent gateway authorization rather than a plan charge."
                : ""}
            </p>
          </>
        )}
      </Dialog>
    </div>
  );
}
