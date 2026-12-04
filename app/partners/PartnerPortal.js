"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import styles from "./PartnerPortal.module.css";

async function partnerRequest(path, options = {}) {
  // # The browser never reads the affiliate token. Only the separate HttpOnly
  // # session cookie is sent to same-origin Next.js routes, then on to FastAPI.
  const response = await fetch(`/api/partners/${path}`, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers: options.body ? { "Content-Type": "application/json" } : {},
    signal: options.signal || AbortSignal.timeout(40000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.detail || "Partner request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

const money = (value, currency) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const date = (value) => (value ? new Date(value).toLocaleDateString() : "—");
function futureDate() {
  const value = new Date(Date.now() + 30 * 86400000);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function Confirmation({ title, children, onConfirm, onClose, busy }) {
  const ref = useRef(null);
  const previous = useRef(null);
  useEffect(() => {
    previous.current = document.activeElement;
    ref.current?.focus();
    return () => previous.current?.focus();
  }, []);
  return (
    <div className={styles.overlay}>
      <section
        className={styles.confirm}
        role="dialog"
        aria-modal="true"
        aria-labelledby="partner-confirm-title"
        tabIndex={-1}
        ref={ref}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) onClose();
          if (event.key === "Tab") {
            const buttons = [
              ...ref.current.querySelectorAll("button:not(:disabled)"),
            ];
            if (!buttons.length) {
              event.preventDefault();
              return;
            }
            if (
              event.shiftKey &&
              (document.activeElement === buttons[0] ||
                document.activeElement === ref.current)
            ) {
              event.preventDefault();
              buttons.at(-1)?.focus();
            } else if (
              !event.shiftKey &&
              document.activeElement === buttons.at(-1)
            ) {
              event.preventDefault();
              buttons[0]?.focus();
            }
          }
        }}
      >
        <h2 id="partner-confirm-title">{title}</h2>
        {children}
        <footer>
          <button disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            disabled={busy}
            className={styles.primary}
            onClick={onConfirm}
          >
            {busy ? "Processing…" : "Confirm"}
          </button>
        </footer>
      </section>
    </div>
  );
}

export default function PartnerPortal({ mode }) {
  const router = useRouter();
  const passwordId = useId();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(mode === "dashboard");
  const [error, setError] = useState("");
  const [failureStatus, setFailureStatus] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState("overview");
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [codeFilter, setCodeFilter] = useState("");
  const [coupon, setCoupon] = useState({
    code: "",
    name: "",
    validUntil: futureDate(),
    maxTotalRedemptions: "",
  });
  const [availability, setAvailability] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("UPI");
  const [payoutEditing, setPayoutEditing] = useState(false);
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    if (
      mode === "login" &&
      new URLSearchParams(window.location.search).get("signout") === "local"
    )
      setNotice(
        "Signed out in this browser. Server-side session revocation could not be confirmed.",
      );
    if (mode === "dashboard") setLoading(true);
    partnerRequest("me", { signal: controller.signal })
      .then((data) => {
        setSession(data);
        setError("");
        setFailureStatus(null);
        if (mode === "login" || mode === "register")
          router.replace("/partners/dashboard");
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (mode !== "dashboard") return;
        if (failure.status === 401) {
          router.replace("/partners/login");
          return;
        }
        // # Outages and suspended accounts are visible states, not fake session expiry.
        setError(failure.message);
        setFailureStatus(failure.status);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [mode, reload, router]);

  useEffect(() => {
    if (
      mode !== "dashboard" ||
      !session ||
      !["commissions", "payouts"].includes(tab)
    )
      return;
    const controller = new AbortController();
    setHistoryLoading(true);
    setHistoryError("");
    setHistory(null);
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    if (tab === "commissions" && codeFilter)
      params.set("couponCode", codeFilter);
    partnerRequest(`${tab}?${params}`, { signal: controller.signal })
      .then(setHistory)
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) router.replace("/partners/login");
        else if (failure.status === 403) {
          setFailureStatus(403);
          setError(failure.message);
        } else setHistoryError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [mode, tab, page, codeFilter, reload, session, router]);

  async function action(task) {
    // # Serialize mutations. Retrying a timed-out payout or signup is never automatic.
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (failure) {
      if (failure.status === 401 && mode === "dashboard")
        router.replace("/partners/login");
      else {
        setError(failure.message);
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function authenticate(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = { email: form.get("email"), password: form.get("password") };
    if (mode === "register") {
      input.name = form.get("name");
      if (form.get("phone")) input.phone = form.get("phone");
    }
    await action(async () => {
      await partnerRequest(mode, {
        method: "POST",
        body: JSON.stringify(input),
      });
      router.replace("/partners/dashboard");
    });
  }

  async function logout() {
    if (working.current) return;
    setBusy(true);
    try {
      await partnerRequest("logout", { method: "POST", body: "{}" });
      router.replace("/partners/login");
    } catch (failure) {
      if (failure.status === 401) router.replace("/partners/login");
      else if (failure.status >= 500)
        router.replace("/partners/login?signout=local");
      else
        setError(
          "Sign-out could not be confirmed. Check your connection and try again.",
        );
    } finally {
      setBusy(false);
    }
  }

  function chooseTab(value) {
    setTab(value);
    setPage(1);
    setHistory(null);
    setError("");
  }
  const partner = session?.partner;
  const codes = session?.couponCodes || [];

  const header = (
    <header className={styles.header}>
      <Link href="/partners" className={styles.brand}>
        simple<span>ads</span>
        <small>PARTNER PORTAL</small>
      </Link>
      <nav aria-label="Partner account">
        {mode === "dashboard" ? (
          <>
            <span className={styles.account}>
              {partner?.name || "Partner workspace"}
            </span>
            <button disabled={busy} onClick={logout}>
              <LogOut size={16} />
              Sign out
            </button>
          </>
        ) : (
          <>
            <Link href="/">
              Main website
              <ArrowUpRight size={14} />
            </Link>
            {mode !== "login" && <Link href="/partners/login">Sign in</Link>}
            {mode !== "register" && (
              <Link className={styles.primary} href="/partners/register">
                Become a partner
                <ArrowRight size={15} />
              </Link>
            )}
          </>
        )}
      </nav>
    </header>
  );

  if (mode === "welcome")
    return (
      <div className={styles.portal}>
        {header}
        <main className={styles.landing}>
          <section>
            <span className={styles.eyebrow}>A SHARED WAY TO GROW</span>
            <h1>
              Good connections.
              <br />
              <em>New possibilities.</em>
            </h1>
            <p>
              Introduce Simpleads to your network. Create your referral codes
              and keep your commissions and withdrawals in one dedicated
              workspace.
            </p>
            <div className={styles.actions}>
              <Link
                className={styles.primary}
                href={session ? "/partners/dashboard" : "/partners/register"}
              >
                {session ? "Open your dashboard" : "Join the partner program"}
                <ArrowRight size={18} />
              </Link>
              <Link href="/partners/login">Already a partner? Sign in</Link>
            </div>
            <small>
              A separate partner account. No Leadgen customer account required.
            </small>
          </section>
          <aside className={styles.programCard}>
            <div className={styles.cardTop}>
              <span>YOUR PARTNER WORKSPACE</span>
              <span className={styles.dot} />
            </div>
            {[
              [
                Tag,
                "Make it yours",
                "Create referral codes using your assigned program’s discount and commission rules.",
              ],
              [
                Users,
                "Follow your referrals",
                "See your own code performance and customer commission history.",
              ],
              [
                Wallet,
                "Keep earnings in view",
                "Track available balances and request withdrawals when eligible.",
              ],
            ].map(([Icon, title, description], index) => (
              <div className={styles.programStep} key={title}>
                <span>0{index + 1}</span>
                <Icon size={22} />
                <div>
                  <h2>{title}</h2>
                  <p>{description}</p>
                </div>
              </div>
            ))}
            <footer>One portal. Your codes, your commissions.</footer>
          </aside>
        </main>
      </div>
    );

  if (mode === "login" || mode === "register")
    return (
      <div className={styles.portal}>
        {header}
        <main className={styles.authLayout}>
          <section className={styles.authIntro}>
            <span className={styles.eyebrow}>SIMPLEADS PARTNERS</span>
            <h1>
              {mode === "register" ? (
                <>
                  Your network.
                  <br />
                  <em>Your next chapter.</em>
                </>
              ) : (
                <>
                  Welcome back
                  <br />
                  <em>to your workspace.</em>
                </>
              )}
            </h1>
            <p>
              {mode === "register"
                ? "Create your partner profile, choose your codes, and start making introductions."
                : "Sign in with your affiliate profile to manage your codes, earnings and payout requests."}
            </p>
            <Link href="/partners">
              Explore the partner program
              <ArrowRight size={16} />
            </Link>
          </section>
          <section className={styles.authCard}>
            <span className={styles.eyebrow}>PARTNER ACCOUNT</span>
            <h2>{mode === "register" ? "Become a partner" : "Sign in"}</h2>
            <p>
              {mode === "register"
                ? "Your account will use the program’s default partner tier."
                : "Use your partner email and password, separate from your product login."}
            </p>
            <form onSubmit={authenticate}>
              {notice && (
                <p className={styles.notice} role="status">
                  {notice}
                </p>
              )}
              <fieldset disabled={busy}>
                {mode === "register" && (
                  <label>
                    Full name
                    <input
                      name="name"
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={100}
                    />
                  </label>
                )}
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                  />
                </label>
                {/* # The toggle is a separate control so the password label stays unambiguous. */}
                <div className={styles.passwordField}>
                  <label htmlFor={passwordId}>Password</label>
                  <div className={styles.passwordControl}>
                    <input
                      id={passwordId}
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete={
                        mode === "register"
                          ? "new-password"
                          : "current-password"
                      }
                      required
                      minLength={mode === "register" ? 6 : 1}
                      maxLength={256}
                    />
                    <button
                      type="button"
                      aria-label={
                        passwordVisible ? "Hide password" : "Show password"
                      }
                      aria-controls={passwordId}
                      aria-pressed={passwordVisible}
                      onClick={() => setPasswordVisible((value) => !value)}
                    >
                      {passwordVisible ? (
                        <EyeOff size={19} aria-hidden="true" />
                      ) : (
                        <Eye size={19} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {mode === "register" && (
                    <small>
                      At least 6 characters. Use a strong, unique password.
                    </small>
                  )}
                </div>
                {mode === "register" && (
                  <label>
                    <span className={styles.fieldTitle}>
                      Phone<span className={styles.optional}>(optional)</span>
                    </span>
                    <input
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      maxLength={30}
                    />
                  </label>
                )}
                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}
                <button
                  className={styles.primary}
                  type="submit"
                  disabled={busy}
                >
                  {busy ? (
                    <>
                      <Loader2 size={17} className={styles.spin} />
                      Please wait…
                    </>
                  ) : (
                    <>
                      {mode === "register"
                        ? "Create partner account"
                        : "Open your workspace"}
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </fieldset>
            </form>
            <p className={styles.authSwitch}>
              {mode === "register"
                ? "Already a partner?"
                : "New to the program?"}{" "}
              <Link
                href={
                  mode === "register" ? "/partners/login" : "/partners/register"
                }
              >
                {mode === "register" ? "Sign in" : "Create an account"}
              </Link>
            </p>
            <p className={styles.help}>
              Need account access help?{" "}
              <Link href="/contact">Contact support</Link>.
            </p>
          </section>
        </main>
      </div>
    );

  if (loading && !session)
    return (
      <div className={styles.portal}>
        {header}
        <main className={styles.center} role="status">
          <Loader2 className={styles.spin} />
          Opening your partner workspace…
        </main>
      </div>
    );
  if (!session || failureStatus === 403)
    return (
      <div className={styles.portal}>
        {header}
        <main className={styles.center}>
          <h1>
            {failureStatus === 403
              ? "Account access restricted"
              : "Your workspace is temporarily unavailable"}
          </h1>
          <p role="alert">
            {error || "Please wait while we confirm your session."}
          </p>
          <div className={styles.actions}>
            <button onClick={() => setReload((value) => value + 1)}>
              Try again
            </button>
            <button onClick={logout}>Sign out</button>
          </div>
        </main>
      </div>
    );

  async function createCoupon(event) {
    event.preventDefault();
    await action(async () => {
      await partnerRequest("coupons", {
        method: "POST",
        body: JSON.stringify({
          code: coupon.code,
          ...(coupon.name.trim() ? { name: coupon.name.trim() } : {}),
          validUntil: new Date(coupon.validUntil).toISOString(),
          maxTotalRedemptions:
            coupon.maxTotalRedemptions === ""
              ? null
              : Number(coupon.maxTotalRedemptions),
        }),
      });
      setCoupon({
        code: "",
        name: "",
        validUntil: futureDate(),
        maxTotalRedemptions: "",
      });
      setAvailability("");
      setNotice("Your coupon code is ready to share.");
      setReload((value) => value + 1);
    });
  }

  async function confirmAction() {
    const current = confirmation;
    setConfirmation(null);
    await action(async () => {
      if (current.type === "delete") {
        const data = await partnerRequest(
          `coupons/${encodeURIComponent(current.code)}`,
          { method: "DELETE" },
        );
        setNotice(
          data.mode === "HARD_DELETED"
            ? "Unused code deleted."
            : "Code deactivated. Earned commissions are preserved.",
        );
      } else {
        await partnerRequest("payouts/request", {
          method: "POST",
          body: JSON.stringify({ currency: current.currency }),
        });
        setNotice(
          "Withdrawal requested. You can follow its status in payout history.",
        );
      }
      setReload((value) => value + 1);
    });
  }

  return (
    <div className={styles.portal}>
      {header}
      <main className={styles.workspace}>
        <aside className={styles.rail}>
          <span className={styles.eyebrow}>YOUR WORKSPACE</span>
          {[
            ["overview", LayoutDashboard, "Overview"],
            ["codes", Tag, "Referral codes"],
            ["commissions", Users, "Commissions"],
            ["payouts", Wallet, "Payouts"],
          ].map(([value, Icon, label]) => (
            <button
              key={value}
              aria-current={tab === value ? "page" : undefined}
              onClick={() => chooseTab(value)}
            >
              <Icon size={19} />
              {label}
              <ArrowUpRight size={14} />
            </button>
          ))}
          <div className={styles.tier}>
            <span>Assigned tier</span>
            <strong>{partner.tierId || "Default tier"}</strong>
            <small>
              {partner.commissionType === "PERCENTAGE"
                ? `${partner.commissionValue}% commission`
                : "Fixed commission program"}
            </small>
          </div>
        </aside>
        <section className={styles.content}>
          <div className={styles.pageHeading}>
            <div>
              <span className={styles.eyebrow}>PARTNER PORTAL</span>
              <h1>
                {tab === "overview"
                  ? `Hello, ${partner.name.split(" ")[0]}.`
                  : tab === "codes"
                    ? "Your referral codes"
                    : tab === "commissions"
                      ? "Your commissions"
                      : "Payouts & settings"}
              </h1>
              <p>
                {tab === "overview"
                  ? "A clear view of the introductions you’ve made."
                  : tab === "codes"
                    ? "Create a code, share it with your network, follow its performance."
                    : tab === "commissions"
                      ? "The purchases attributed to your codes and the commissions they earned."
                      : "Manage where your earnings go and follow withdrawal requests."}
              </p>
            </div>
            <button
              disabled={busy || loading}
              onClick={() => setReload((value) => value + 1)}
            >
              <RefreshCw size={16} className={loading ? styles.spin : ""} />
              Refresh
            </button>
          </div>
          {notice && (
            <div className={styles.notice} role="status">
              <Check size={17} />
              {notice}
              <button
                onClick={() => setNotice("")}
                aria-label="Dismiss message"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}
          {(tab === "overview" || tab === "payouts") && (
            <div className={styles.balances}>
              {["INR", "USD"].map((currency) => (
                <article key={currency}>
                  <span>{currency} · Available to withdraw</span>
                  <strong>
                    {money(partner.balances?.[currency]?.available, currency)}
                  </strong>
                  <div>
                    <small>
                      Total paid{" "}
                      {money(partner.balances?.[currency]?.totalPaid, currency)}
                    </small>
                    <button
                      disabled={
                        busy ||
                        !partner.payoutSettings?.configured ||
                        !(partner.balances?.[currency]?.available > 0)
                      }
                      onClick={() =>
                        setConfirmation({
                          type: "payout",
                          currency,
                          amount: partner.balances[currency].available,
                        })
                      }
                    >
                      Request withdrawal
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {tab === "overview" && (
            <>
              <div className={styles.summary}>
                {[
                  ["Referral records", session.stats.totalReferrals],
                  ["Approved commissions", session.stats.approvedCount],
                  ["Paid commissions", session.stats.paidCount],
                ].map(([label, value]) => (
                  <article key={label}>
                    <span>{label}</span>
                    <strong>{value ?? 0}</strong>
                  </article>
                ))}
              </div>
              <div className={styles.overviewNote}>
                <Tag size={26} />
                <div>
                  <h2>Every introduction starts with your code.</h2>
                  <p>
                    Your assigned tier sets the customer discount, commission
                    and eligible plans. Create a code to get started.
                  </p>
                  <button onClick={() => chooseTab("codes")}>
                    Manage referral codes
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
              <p className={styles.finePrint}>
                Commissions apply to qualifying initial purchases. Subscription
                renewals do not earn repeat commission. Withdrawal eligibility
                is checked against your program’s current minimum.
              </p>
            </>
          )}
          {tab === "codes" && (
            <>
              <section className={styles.panel}>
                <h2>Create a referral code</h2>
                <p>
                  Discounts and commission rates are set by your assigned tier.
                  The service enforces your active-code limit.
                </p>
                <form onSubmit={createCoupon}>
                  <fieldset disabled={busy} className={styles.formGrid}>
                    <label>
                      Code
                      <div className={styles.inline}>
                        <input
                          required
                          pattern="[A-Z0-9_-]{3,30}"
                          minLength={3}
                          maxLength={30}
                          value={coupon.code}
                          onChange={(event) => {
                            setCoupon({
                              ...coupon,
                              code: event.target.value.toUpperCase(),
                            });
                            setAvailability("");
                          }}
                        />
                        <button
                          type="button"
                          disabled={!/^[A-Z0-9_-]{3,30}$/.test(coupon.code)}
                          onClick={() =>
                            action(async () => {
                              const data = await partnerRequest(
                                "coupons/validate",
                                {
                                  method: "POST",
                                  body: JSON.stringify({ code: coupon.code }),
                                },
                              );
                              setAvailability(
                                data.available
                                  ? "Code is available. Availability is confirmed again when saved."
                                  : "This code is already taken or invalid.",
                              );
                            })
                          }
                        >
                          Check
                        </button>
                      </div>
                      {availability && (
                        <small role="status">{availability}</small>
                      )}
                    </label>
                    <label>
                      <span className={styles.fieldTitle}>
                        Label<span className={styles.optional}>(optional)</span>
                      </span>
                      <input
                        maxLength={150}
                        value={coupon.name}
                        onChange={(event) =>
                          setCoupon({ ...coupon, name: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      Expires at
                      <input
                        required
                        type="datetime-local"
                        value={coupon.validUntil}
                        onChange={(event) =>
                          setCoupon({
                            ...coupon,
                            validUntil: event.target.value,
                          })
                        }
                      />
                      <small>Your local timezone.</small>
                    </label>
                    <label>
                      <span className={styles.fieldTitle}>
                        Usage limit
                        <span className={styles.optional}>(optional)</span>
                      </span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="Unlimited until expiry"
                        value={coupon.maxTotalRedemptions}
                        onChange={(event) =>
                          setCoupon({
                            ...coupon,
                            maxTotalRedemptions: event.target.value,
                          })
                        }
                      />
                    </label>
                    <div className={styles.formActions}>
                      <button
                        type="submit"
                        className={styles.primary}
                        disabled={busy}
                      >
                        <Plus size={17} />
                        {busy ? "Please wait…" : "Create code"}
                      </button>
                    </div>
                  </fieldset>
                </form>
              </section>
              <section className={styles.panel}>
                <h2>
                  Your codes{" "}
                  <span className={styles.count}>{codes.length}</span>
                </h2>
                <div className={styles.tableWrap}>
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Customer discount</th>
                        <th>Claimed slots</th>
                        <th>Commission records</th>
                        <th>Expires</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {codes.length ? (
                        codes.map((item) => (
                          <tr key={item.code}>
                            <td>
                              <strong className={styles.mono}>
                                {item.code}
                              </strong>
                              <small>{item.name}</small>
                              <span className={styles.badge}>
                                {!item.isActive
                                  ? "Inactive"
                                  : item.validUntil &&
                                      new Date(item.validUntil) <= new Date()
                                    ? "Expired"
                                    : "Enabled"}
                              </span>
                            </td>
                            <td>
                              {item.discountType === "PERCENTAGE"
                                ? `${item.discountValue}%`
                                : item.discountValue}
                              <small>
                                {item.commissionType === "PERCENTAGE"
                                  ? `${item.commissionValue}% commission`
                                  : "Fixed commission"}
                              </small>
                            </td>
                            <td>{item.redemptionCount}</td>
                            <td>{item.committedCount}</td>
                            <td>{date(item.validUntil)}</td>
                            <td>
                              <div className={styles.inline}>
                                <button
                                  aria-label={`Copy ${item.code}`}
                                  onClick={() =>
                                    action(async () => {
                                      await navigator.clipboard.writeText(
                                        item.code,
                                      );
                                      setNotice(`${item.code} copied.`);
                                    })
                                  }
                                >
                                  <Copy size={16} />
                                </button>
                                <button
                                  disabled={busy}
                                  aria-label={`Remove ${item.code}`}
                                  onClick={() =>
                                    setConfirmation({
                                      type: "delete",
                                      code: item.code,
                                    })
                                  }
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className={styles.empty}>
                            No codes yet. Create your first referral code above.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className={styles.finePrint}>
                  Claimed slots can include unpaid checkouts. Commission records
                  are tracked separately. The current service returns up to 100
                  of your most recent codes.
                </p>
              </section>
            </>
          )}
          {tab === "commissions" && (
            <section className={styles.panel}>
              <div className={styles.sectionHeading}>
                <h2>Commission history</h2>
                <select
                  aria-label="Filter by referral code"
                  value={codeFilter}
                  onChange={(event) => {
                    setCodeFilter(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All codes</option>
                  {codes.map((item) => (
                    <option key={item.code}>{item.code}</option>
                  ))}
                </select>
              </div>
              {historyError && (
                <p className={styles.error} role="alert">
                  {historyError}
                </p>
              )}
              <div className={styles.tableWrap}>
                <table>
                  <thead>
                    <tr>
                      <th>Customer / code</th>
                      <th>Purchase amount</th>
                      <th>Your commission</th>
                      <th>Status</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyLoading ? (
                      <tr>
                        <td colSpan={5}>Loading commissions…</td>
                      </tr>
                    ) : history?.commissions?.length ? (
                      history.commissions.map((item) => (
                        <tr key={item.commissionId}>
                          <td>
                            {item.customerEmail}
                            <small className={styles.mono}>
                              {item.couponCode}
                            </small>
                          </td>
                          <td>{money(item.grossAmount, item.currency)}</td>
                          <td>{money(item.commissionAmount, item.currency)}</td>
                          <td>
                            <span className={styles.badge}>{item.status}</span>
                          </td>
                          <td>{date(item.createdAt)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className={styles.empty}>
                          No commission records to show.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {tab === "payouts" && (
            <>
              <section
                className={styles.panel}
                aria-labelledby="saved-payout-title"
              >
                <div className={styles.sectionHeading}>
                  <h2 id="saved-payout-title">Saved payout settings</h2>
                  {partner.payoutSettings?.configured && (
                    <span className={styles.savedStatus}>
                      <Check size={15} />
                      Saved
                    </span>
                  )}
                </div>
                {partner.payoutSettings?.configured ? (
                  <>
                    <p>
                      Your current withdrawal destination. This confirms the
                      saved details, not bank or UPI verification.
                    </p>
                    <dl className={styles.savedSettings}>
                      <div>
                        <dt>Payment method</dt>
                        <dd>
                          {partner.payoutSettings.method === "UPI"
                            ? "UPI"
                            : "Bank transfer"}
                        </dd>
                      </div>
                      {partner.payoutSettings.method === "UPI" ? (
                        <div>
                          <dt>UPI ID</dt>
                          <dd className={styles.mono}>
                            {partner.payoutSettings.upiId || "Not provided"}
                          </dd>
                        </div>
                      ) : (
                        <>
                          <div>
                            <dt>Account holder</dt>
                            <dd>
                              {partner.payoutSettings.accountHolderName ||
                                "Not provided"}
                            </dd>
                          </div>
                          <div>
                            <dt>Account number</dt>
                            <dd className={styles.mono}>
                              ????{" "}
                              {partner.payoutSettings.accountLast4 || "????"}
                            </dd>
                          </div>
                          <div>
                            <dt>IFSC</dt>
                            <dd className={styles.mono}>
                              {partner.payoutSettings.ifscCode ||
                                "Not provided"}
                            </dd>
                          </div>
                          <div>
                            <dt>Bank</dt>
                            <dd>
                              {partner.payoutSettings.bankName ||
                                "Not provided"}
                            </dd>
                          </div>
                        </>
                      )}
                    </dl>
                    {!payoutEditing && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          setPayoutMethod(partner.payoutSettings.method);
                          setPayoutEditing(true);
                        }}
                      >
                        Change payout details
                        <ArrowRight size={16} />
                      </button>
                    )}
                  </>
                ) : (
                  <p>
                    No payout destination saved yet. Add your UPI or bank
                    details below before requesting a withdrawal.
                  </p>
                )}
              </section>
              {(!partner.payoutSettings?.configured || payoutEditing) && (
                <section className={styles.panel}>
                  <div className={styles.sectionHeading}>
                    <h2>
                      {partner.payoutSettings?.configured
                        ? "Change payout details"
                        : "Add payout details"}
                    </h2>
                    {partner.payoutSettings?.configured && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPayoutEditing(false)}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <p>
                    Enter the complete destination details. Saving replaces your
                    previous payout destination.
                  </p>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      const input = { method: payoutMethod };
                      for (const name of payoutMethod === "UPI"
                        ? ["upiId"]
                        : [
                            "accountHolderName",
                            "accountNumber",
                            "ifscCode",
                            "bankName",
                          ]) {
                        if (form.get(name)) input[name] = form.get(name);
                      }
                      const element = event.currentTarget;
                      action(async () => {
                        const saved = await partnerRequest("payout-settings", {
                          method: "PUT",
                          body: JSON.stringify(input),
                        });
                        // # Render the persisted settings immediately; /me reload keeps them in sync.
                        setSession((previous) => ({
                          ...previous,
                          partner: {
                            ...previous.partner,
                            payoutSettings: saved.payoutSettings,
                          },
                        }));
                        setPayoutEditing(false);
                        element.reset();
                        setNotice("Payout destination saved.");
                        setReload((value) => value + 1);
                      });
                    }}
                  >
                    <fieldset disabled={busy} className={styles.formGrid}>
                      <label>
                        Payment method
                        <select
                          value={payoutMethod}
                          onChange={(event) =>
                            setPayoutMethod(event.target.value)
                          }
                        >
                          <option value="UPI">UPI</option>
                          <option value="BANK_TRANSFER">Bank transfer</option>
                        </select>
                      </label>
                      {payoutMethod === "UPI" ? (
                        <label>
                          UPI ID
                          <input
                            name="upiId"
                            required
                            maxLength={100}
                            placeholder="name@bank"
                            autoComplete="off"
                          />
                        </label>
                      ) : (
                        <>
                          <label>
                            Account holder
                            <input
                              name="accountHolderName"
                              required
                              minLength={2}
                              maxLength={100}
                              autoComplete="off"
                            />
                          </label>
                          <label>
                            Account number
                            <input
                              name="accountNumber"
                              required
                              inputMode="numeric"
                              pattern="[0-9]{6,34}"
                              minLength={6}
                              maxLength={34}
                              autoComplete="off"
                            />
                          </label>
                          <label>
                            IFSC
                            <input
                              name="ifscCode"
                              required
                              minLength={6}
                              maxLength={15}
                              autoComplete="off"
                            />
                          </label>
                          <label>
                            <span className={styles.fieldTitle}>
                              Bank name
                              <span className={styles.optional}>
                                (optional)
                              </span>
                            </span>
                            <input
                              name="bankName"
                              maxLength={100}
                              autoComplete="off"
                            />
                          </label>
                        </>
                      )}
                      <div className={styles.formActions}>
                        <button
                          type="submit"
                          className={styles.primary}
                          disabled={busy}
                        >
                          <CreditCard size={16} />
                          Save payout details
                        </button>
                      </div>
                    </fieldset>
                  </form>
                </section>
              )}
              <section className={styles.panel}>
                <h2>Withdrawal history</h2>
                <p>
                  Requests are reviewed and settled by the team. A submitted
                  request does not confirm a bank transfer.
                </p>
                {historyError && (
                  <p className={styles.error} role="alert">
                    {historyError}
                  </p>
                )}
                <div className={styles.tableWrap}>
                  <table>
                    <thead>
                      <tr>
                        <th>Requested</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Status</th>
                        <th>Reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyLoading ? (
                        <tr>
                          <td colSpan={5}>Loading payouts…</td>
                        </tr>
                      ) : history?.payouts?.length ? (
                        history.payouts.map((item) => (
                          <tr key={item.payoutId}>
                            <td>{date(item.requestedAt)}</td>
                            <td>{money(item.amount, item.currency)}</td>
                            <td>
                              {item.payoutMethod === "UPI"
                                ? "UPI"
                                : "Bank transfer"}
                            </td>
                            <td>
                              <span className={styles.badge}>
                                {item.status}
                              </span>
                            </td>
                            <td>
                              {item.transactionReference || "—"}
                              {item.notes && <small>{item.notes}</small>}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className={styles.empty}>
                            No withdrawal requests yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          {["commissions", "payouts"].includes(tab) && (
            <footer className={styles.pagination}>
              <span>{history?.total ?? 0} records</span>
              <div>
                <button
                  disabled={page <= 1 || historyLoading}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {page} of {history?.totalPages || 1}
                </span>
                <button
                  disabled={!history?.hasNextPage || historyLoading}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </footer>
          )}
        </section>
      </main>
      {confirmation && (
        <Confirmation
          title={
            confirmation.type === "delete"
              ? `Remove ${confirmation.code}?`
              : `Request ${money(confirmation.amount, confirmation.currency)}?`
          }
          busy={busy}
          onClose={() => setConfirmation(null)}
          onConfirm={confirmAction}
        >
          <p>
            {confirmation.type === "delete"
              ? "Unused codes are deleted. Previously used codes are deactivated while preserving earned commissions."
              : "This requests withdrawal of your available balance in this currency. The service checks your current balance and program minimum before creating the request."}
          </p>
        </Confirmation>
      )}
    </div>
  );
}
