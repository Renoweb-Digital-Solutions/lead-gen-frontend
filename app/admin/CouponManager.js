"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Copy,
  Plus,
  RefreshCw,
  Search,
  Tag,
  X,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Power,
} from "lucide-react";
import styles from "./CouponManager.module.css";

const LABELS = {
  active: "Active",
  inactive: "Inactive",
  scheduled: "Scheduled",
  expired: "Expired",
  exhausted: "Limit reached",
};
const APPLICATIONS = ["SIMPLEADS", "FLAWDITS", "RENOWEB_PLUS"];

async function couponRequest(path = "", options = {}) {
  // # Only same-origin Next.js routes are called from the browser. FastAPI owns authorization.
  const token = localStorage.getItem("renoweb_jwt");
  if (!token)
    throw new Error(
      "Your session has expired. Sign in to the admin panel again.",
    );
  const response = await fetch(`/api/admin/coupons${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
    signal: options.signal || AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Coupon request failed.");
  return data;
}

function localDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function readableDate(value) {
  return value ? new Date(value).toLocaleString() : "Not set";
}

function StateBadge({ coupon }) {
  return (
    <span className={styles.badge} data-state={coupon.state}>
      {LABELS[coupon.state] || coupon.state}
    </span>
  );
}

function DiscountLabel({ coupon }) {
  return (
    <>
      {coupon.discountType === "PERCENTAGE"
        ? `${coupon.discountValue}%`
        : `${coupon.currency || "ALL"} ${coupon.discountValue}`}{" "}
      off
    </>
  );
}

function Dialog({ title, children, onClose, busy = false, wide = false }) {
  const id = useId();
  const ref = useRef(null);
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    // # Trap focus and restore it to the launching button; avoid changing global theme state.
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = ref.current;
    panel.querySelector("input, button, select, textarea")?.focus();
    const onKey = (event) => {
      if (event.key === "Escape" && !latest.current.busy)
        latest.current.onClose();
      if (event.key !== "Tab") return;
      const controls = [
        ...panel.querySelectorAll(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]",
        ),
      ];
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    panel.addEventListener("keydown", onKey);
    return () => {
      panel.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, []);
  return (
    <div className={styles.overlay}>
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={`${styles.dialog} ${wide ? styles.wide : ""}`}
      >
        <header className={styles.dialogHeader}>
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function initialForm(coupon) {
  return {
    code: coupon?.code || "",
    name: coupon?.name || "",
    description: coupon?.description || "",
    discountType: coupon?.discountType || "PERCENTAGE",
    discountValue: coupon?.discountValue ?? 10,
    currency: coupon?.currency || "ALL",
    maxDiscountAmount: coupon?.maxDiscountAmount ?? "",
    minOrderAmount: coupon?.minOrderAmount ?? 0,
    maxTotalRedemptions: coupon?.maxTotalRedemptions ?? "",
    maxRedemptionsPerUser: coupon?.maxRedemptionsPerUser ?? 1,
    applicableWebsites: coupon?.applicableWebsites || ["SIMPLEADS"],
    applicableBillingTypes: coupon?.applicableBillingTypes || "ALL",
    applicablePlanIds: coupon?.applicablePlanIds || [],
    validFrom: localDate(coupon?.validFrom),
    validUntil: localDate(
      coupon?.validUntil || new Date(Date.now() + 30 * 86400000),
    ),
    isActive: coupon?.isActive ?? true,
    affiliateCommissionType: coupon?.affiliateCommissionType || "",
    affiliateCommissionValue: coupon?.affiliateCommissionValue ?? "",
    razorpayOfferId: coupon?.razorpayOfferId || "",
  };
}

function CouponEditor({ coupon, onClose, onSaved }) {
  const [form, setForm] = useState(() => initialForm(coupon));
  const [plans, setPlans] = useState([]);
  const [plansError, setPlansError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [plansReady, setPlansReady] = useState(false);
  const edit = Boolean(coupon);
  const set = (field, value) =>
    setForm((previous) => ({ ...previous, [field]: value }));
  useEffect(() => {
    const controller = new AbortController();
    couponRequest("/plans", { signal: controller.signal })
      .then((data) => {
        setPlans(data.plans);
        setPlansReady(true);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setPlansError(failure.message);
      });
    return () => controller.abort();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!form.applicableWebsites.length) {
      setError("Choose at least one application.");
      return;
    }
    setBusy(true);
    try {
      // # Convert local input dates once at the boundary; the API requires timezone-aware ISO.
      // # Updates exclude immutable code/owner/counters and the unsupported per-user limit edit.
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        currency: form.currency,
        maxDiscountAmount:
          form.maxDiscountAmount === "" ? null : Number(form.maxDiscountAmount),
        minOrderAmount: Number(form.minOrderAmount),
        maxTotalRedemptions:
          form.maxTotalRedemptions === ""
            ? null
            : Number(form.maxTotalRedemptions),
        applicableWebsites: form.applicableWebsites,
        applicableBillingTypes: form.applicableBillingTypes,
        applicablePlanIds: form.applicablePlanIds,
        validFrom: form.validFrom
          ? new Date(form.validFrom).toISOString()
          : null,
        validUntil: new Date(form.validUntil).toISOString(),
        isActive: form.isActive,
      };
      if (!edit) {
        payload.code = form.code.trim().toUpperCase();
        payload.maxRedemptionsPerUser = Number(form.maxRedemptionsPerUser);
      }
      if (coupon?.isAffiliateCode) {
        // # Null explicitly clears an admin commission override, restoring service-side defaults.
        payload.affiliateCommissionType = form.affiliateCommissionType || null;
        payload.affiliateCommissionValue =
          !form.affiliateCommissionType || form.affiliateCommissionValue === ""
            ? null
            : Number(form.affiliateCommissionValue);
      }
      // # Provider offer references can only be changed on an existing coupon through PATCH.
      if (edit) payload.razorpayOfferId = form.razorpayOfferId.trim() || null;
      const result = await couponRequest(
        edit ? `/${encodeURIComponent(coupon.code)}` : "",
        { method: edit ? "PATCH" : "POST", body: JSON.stringify(payload) },
      );
      onSaved(result.coupon, edit ? "Coupon updated." : "Coupon created.");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function generateCode() {
    const values = new Uint8Array(4);
    crypto.getRandomValues(values);
    set(
      "code",
      `PROMO-${Array.from(values, (value) =>
        value.toString(16).padStart(2, "0"),
      )
        .join("")
        .toUpperCase()}`,
    );
  }

  return (
    <Dialog
      title={edit ? `Edit ${coupon.code}` : "Create coupon"}
      onClose={onClose}
      busy={busy}
      wide
    >
      <form onSubmit={save} className={styles.form}>
        <fieldset disabled={busy}>
          <legend>Coupon details</legend>
          <div className={styles.grid}>
            <label>
              Code
              <div className={styles.codeInput}>
                <input
                  required
                  disabled={edit}
                  pattern="[A-Za-z0-9_-]{3,30}"
                  minLength={3}
                  maxLength={30}
                  value={form.code}
                  onChange={(event) =>
                    set("code", event.target.value.toUpperCase())
                  }
                />
                {!edit && (
                  <button type="button" onClick={generateCode}>
                    Generate
                  </button>
                )}
              </div>
            </label>
            <label>
              Name
              <input
                required
                maxLength={150}
                value={form.name}
                onChange={(event) => set("name", event.target.value)}
              />
            </label>
            <label className={styles.full}>
              Description
              <textarea
                maxLength={2000}
                rows={2}
                value={form.description}
                onChange={(event) => set("description", event.target.value)}
              />
            </label>
          </div>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Discount and eligibility</legend>
          <div className={styles.grid}>
            <label>
              Discount type
              <select
                value={form.discountType}
                onChange={(event) => set("discountType", event.target.value)}
              >
                <option value="PERCENTAGE">Percentage</option>
                <option value="FLAT">Fixed amount</option>
              </select>
            </label>
            <label>
              Discount value
              <input
                required
                type="number"
                min="0.01"
                max={form.discountType === "PERCENTAGE" ? 100 : undefined}
                step="0.01"
                value={form.discountValue}
                onChange={(event) => set("discountValue", event.target.value)}
              />
            </label>
            <label>
              Currency
              <select
                value={form.currency}
                onChange={(event) => set("currency", event.target.value)}
              >
                <option value="ALL">All currencies</option>
                <option value="INR">INR</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <label>
              Maximum discount amount
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="No cap"
                value={form.maxDiscountAmount}
                onChange={(event) =>
                  set("maxDiscountAmount", event.target.value)
                }
              />
            </label>
            <label>
              Minimum order amount
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.minOrderAmount}
                onChange={(event) => set("minOrderAmount", event.target.value)}
              />
            </label>
            <label>
              Purchase type
              <select
                value={form.applicableBillingTypes}
                onChange={(event) =>
                  set("applicableBillingTypes", event.target.value)
                }
              >
                <option value="ALL">Subscriptions and one-time</option>
                <option value="SUBSCRIPTION">Subscriptions</option>
                <option value="ONE_TIME">One-time purchases</option>
              </select>
            </label>
            <div className={styles.full}>
              <span className={styles.label}>Applications</span>
              <div className={styles.checks}>
                <label>
                  <input
                    type="checkbox"
                    checked={form.applicableWebsites.includes("ALL")}
                    onChange={(event) =>
                      set(
                        "applicableWebsites",
                        event.target.checked ? ["ALL"] : ["SIMPLEADS"],
                      )
                    }
                  />
                  All applications
                </label>
                {APPLICATIONS.map((app) => (
                  <label key={app}>
                    <input
                      type="checkbox"
                      checked={form.applicableWebsites.includes(app)}
                      onChange={(event) =>
                        set(
                          "applicableWebsites",
                          event.target.checked
                            ? [
                                ...form.applicableWebsites.filter(
                                  (value) => value !== "ALL",
                                ),
                                app,
                              ]
                            : form.applicableWebsites.filter(
                                (value) => value !== app,
                              ),
                        )
                      }
                    />
                    {app}
                  </label>
                ))}
              </div>
            </div>
            <label className={styles.full}>
              Eligible plans
              <select
                multiple
                size={5}
                value={form.applicablePlanIds}
                disabled={!plansReady}
                onChange={(event) =>
                  set(
                    "applicablePlanIds",
                    Array.from(
                      event.target.selectedOptions,
                      (option) => option.value,
                    ),
                  )
                }
              >
                {plans.map((plan) => (
                  <option key={plan.planId} value={plan.planId}>
                    {plan.name} · {plan.application} · {plan.currency}{" "}
                    {plan.amount}
                    {plan.active ? "" : " · Inactive"}
                  </option>
                ))}
                {form.applicablePlanIds
                  .filter((id) => !plans.some((plan) => plan.planId === id))
                  .map((id) => (
                    <option key={id} value={id}>
                      {id} · Existing selection
                    </option>
                  ))}
              </select>
              <small>
                No selected plans means all eligible plans. Use Ctrl/Cmd to
                select multiple.
              </small>
            </label>
            <div className={styles.full}>
              <button
                type="button"
                className={styles.link}
                onClick={() => set("applicablePlanIds", [])}
              >
                Clear plan restriction
              </button>
              {plansError && (
                <p role="alert" className={styles.error}>
                  Plan choices could not load: {plansError}. Existing
                  restrictions are retained.
                </p>
              )}
            </div>
          </div>
          <p className={styles.note}>
            Enter amounts in the payment service’s plan currency units.
            Subscription discounts apply to the first billing cycle only.
          </p>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Limits and schedule</legend>
          <div className={styles.grid}>
            <label>
              Total usage limit
              <input
                type="number"
                min="1"
                step="1"
                placeholder="Unlimited"
                value={form.maxTotalRedemptions}
                onChange={(event) =>
                  set("maxTotalRedemptions", event.target.value)
                }
              />
            </label>
            <label>
              Uses per customer
              <input
                type="number"
                min="1"
                step="1"
                disabled={edit}
                value={form.maxRedemptionsPerUser}
                onChange={(event) =>
                  set("maxRedemptionsPerUser", event.target.value)
                }
              />
              {edit && (
                <small>This limit can only be set during creation.</small>
              )}
            </label>
            <label>
              Starts at
              <input
                type="datetime-local"
                value={form.validFrom}
                onChange={(event) => set("validFrom", event.target.value)}
              />
              <small>Leave blank to start immediately.</small>
            </label>
            <label>
              Expires at
              <input
                required
                type="datetime-local"
                value={form.validUntil}
                onChange={(event) => set("validUntil", event.target.value)}
              />
              <small>Dates use your local timezone.</small>
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => set("isActive", event.target.checked)}
              />
              Enabled
            </label>
          </div>
        </fieldset>
        {coupon?.isAffiliateCode && (
          <fieldset disabled={busy}>
            <legend>Affiliate commission override</legend>
            <p className={styles.note}>
              Owner: {coupon.partnerId || "Not supplied"}. Ownership and tier
              assignment are preserved.
            </p>
            <div className={styles.grid}>
              <label>
                Override type
                <select
                  value={form.affiliateCommissionType}
                  onChange={(event) =>
                    set("affiliateCommissionType", event.target.value)
                  }
                >
                  <option value="">Use partner defaults</option>
                  <option value="PERCENTAGE">Percentage</option>
                  <option value="FLAT">Fixed amount</option>
                </select>
              </label>
              <label>
                Override value
                <input
                  type="number"
                  min="0"
                  max={
                    form.affiliateCommissionType === "PERCENTAGE"
                      ? 100
                      : undefined
                  }
                  step="0.01"
                  disabled={!form.affiliateCommissionType}
                  required={Boolean(form.affiliateCommissionType)}
                  value={form.affiliateCommissionValue}
                  onChange={(event) =>
                    set("affiliateCommissionValue", event.target.value)
                  }
                />
              </label>
            </div>
          </fieldset>
        )}
        {edit && (
          <details>
            <summary>Advanced gateway settings</summary>
            <label>
              Razorpay offer reference
              <input
                maxLength={150}
                value={form.razorpayOfferId}
                onChange={(event) => set("razorpayOfferId", event.target.value)}
              />
              <small>Leave blank to remove the existing offer reference.</small>
            </label>
          </details>
        )}
        {error && (
          <div role="alert" className={styles.error}>
            {error}
          </div>
        )}
        <footer className={styles.actions}>
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? "Saving…" : edit ? "Save changes" : "Create coupon"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}

function CouponDetails({ code, onClose, onEdit }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    couponRequest(`/${encodeURIComponent(code)}`, { signal: controller.signal })
      .then(setData)
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [code]);
  const coupon = data?.coupon;
  return (
    <Dialog title={code} onClose={onClose} wide>
      <div className={styles.detailBody}>
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : !coupon ? (
          <p role="status">Loading coupon details…</p>
        ) : (
          <>
            <div className={styles.detailHeading}>
              <div>
                <h3>{coupon.name}</h3>
                <StateBadge coupon={coupon} />
              </div>
              <button onClick={() => onEdit(coupon)}>
                <Pencil size={15} />
                Edit coupon
              </button>
            </div>
            {coupon.description && <p>{coupon.description}</p>}
            <dl className={styles.facts}>
              <div>
                <dt>Discount</dt>
                <dd>
                  <DiscountLabel coupon={coupon} />
                </dd>
              </div>
              <div>
                <dt>Owner</dt>
                <dd>
                  {coupon.isAffiliateCode
                    ? `Affiliate · ${coupon.partnerId || "Unknown partner"}`
                    : "Platform promotion"}
                </dd>
              </div>
              <div>
                <dt>Applications</dt>
                <dd>
                  {coupon.applicableWebsites?.join(", ") || "Not supplied"}
                </dd>
              </div>
              <div>
                <dt>Purchase type</dt>
                <dd>{coupon.applicableBillingTypes || "ALL"}</dd>
              </div>
              <div>
                <dt>Plans</dt>
                <dd>
                  {coupon.applicablePlanIds?.length
                    ? coupon.applicablePlanIds.join(", ")
                    : "All eligible plans"}
                </dd>
              </div>
              <div>
                <dt>Currency</dt>
                <dd>{coupon.currency || "ALL"}</dd>
              </div>
              <div>
                <dt>Minimum purchase</dt>
                <dd>{coupon.minOrderAmount ?? 0}</dd>
              </div>
              <div>
                <dt>Maximum discount</dt>
                <dd>{coupon.maxDiscountAmount ?? "No cap"}</dd>
              </div>
              <div>
                <dt>Claimed usage slots</dt>
                <dd>
                  {coupon.redemptionCount ?? 0} /{" "}
                  {coupon.maxTotalRedemptions ?? "Unlimited"}
                </dd>
              </div>
              <div>
                <dt>Uses per customer</dt>
                <dd>{coupon.maxRedemptionsPerUser ?? "Not supplied"}</dd>
              </div>
              <div>
                <dt>Starts</dt>
                <dd>{readableDate(coupon.validFrom)}</dd>
              </div>
              <div>
                <dt>Expires</dt>
                <dd>{readableDate(coupon.validUntil)}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{readableDate(coupon.createdAt)}</dd>
              </div>
              <div>
                <dt>Last updated</dt>
                <dd>{readableDate(coupon.updatedAt)}</dd>
              </div>
              {coupon.isAffiliateCode && (
                <>
                  <div>
                    <dt>Tier</dt>
                    <dd>{coupon.tierId || "Partner default"}</dd>
                  </div>
                  <div>
                    <dt>Commission override</dt>
                    <dd>
                      {coupon.affiliateCommissionType
                        ? `${coupon.affiliateCommissionValue} ${coupon.affiliateCommissionType === "PERCENTAGE" ? "%" : "flat"}`
                        : "Partner default"}
                    </dd>
                  </div>
                </>
              )}
            </dl>
            <section className={styles.history}>
              <h3>Customer usage</h3>
              <p>
                The payment service reports{" "}
                <strong>
                  {coupon.redemptionCount ?? 0} claimed usage slots
                </strong>
                . This counter can include pending checkouts as well as
                completed redemptions.
              </p>
              <p>
                Customer names, redemption events and confirmed purchase totals
                are not available from the current coupon API. No customer
                history can be shown yet.
              </p>
            </section>
          </>
        )}
      </div>
    </Dialog>
  );
}

export default function CouponManager({ refreshKey }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [kind, setKind] = useState("all");
  const [application, setApplication] = useState("ALL");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState(null);
  const [detailsCode, setDetailsCode] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    // # Abort obsolete requests so a slower response cannot overwrite the latest filters.
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      search: query,
      status,
      kind,
      application,
      page: String(page),
      limit: "20",
    });
    couponRequest(`?${params}`, { signal: controller.signal })
      .then((result) => {
        const lastPage = Math.max(1, Math.ceil(result.total / 20));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setData(result);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, status, kind, application, page, reload, refreshKey]);

  async function toggle() {
    if (saving) return;
    setSaving(true);
    setActionError("");
    try {
      await couponRequest(`/${encodeURIComponent(confirm.code)}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !confirm.isActive }),
      });
      setNotice(
        `${confirm.code} ${confirm.isActive ? "deactivated" : "enabled"}.`,
      );
      setConfirm(null);
      refresh();
    } catch (failure) {
      setActionError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function copy(code) {
    try {
      await navigator.clipboard.writeText(code);
      setNotice(`${code} copied.`);
    } catch {
      setNotice("Could not access the clipboard. Select the code to copy it.");
    }
  }

  return (
    <section className={styles.manager}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>PROMOTIONS</span>
          <h2>Coupons</h2>
          <p>
            Manage platform promotions and affiliate codes across your
            applications.
          </p>
        </div>
        <div className={styles.actions}>
          <button onClick={refresh} disabled={loading}>
            <RefreshCw size={16} className={loading ? styles.spin : ""} />
            Refresh
          </button>
          <button className={styles.primary} onClick={() => setEditor({})}>
            <Plus size={17} />
            Create coupon
          </button>
        </div>
      </header>
      <div className={styles.stats}>
        {[
          ["All coupons", data?.summary.total],
          ["Active now", data?.summary.active],
          ["Scheduled", data?.summary.scheduled],
          ["With usage slots", data?.summary.withUsage],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value ?? "—"}</strong>
          </div>
        ))}
      </div>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search size={17} />
          <input
            aria-label="Search coupons"
            placeholder="Search code, name or partner ID"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          aria-label="Coupon status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="all">All statuses</option>
          {Object.entries(LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <option value="used">With usage slots</option>
        </select>
        <select
          aria-label="Coupon owner type"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value);
            setPage(1);
          }}
        >
          <option value="all">All owners</option>
          <option value="platform">Platform promotions</option>
          <option value="affiliate">Affiliate codes</option>
        </select>
        <select
          aria-label="Application"
          value={application}
          onChange={(event) => {
            setApplication(event.target.value);
            setPage(1);
          }}
        >
          <option value="ALL">All applications</option>
          {APPLICATIONS.map((app) => (
            <option key={app}>{app}</option>
          ))}
        </select>
      </div>
      {notice && (
        <div className={styles.notice} role="status">
          {notice}
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {error ? (
        <div className={styles.error} role="alert">
          {error}
          <button onClick={refresh}>Try again</button>
        </div>
      ) : (
        <div className={styles.tableWrap} aria-busy={loading}>
          <table>
            <thead>
              <tr>
                <th>Coupon</th>
                <th>Status</th>
                <th>Discount</th>
                <th>Owner</th>
                <th>Usage slots</th>
                <th>Expires</th>
                <th>
                  <span className={styles.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className={styles.empty}>
                    Loading coupons…
                  </td>
                </tr>
              ) : !data?.coupons.length ? (
                <tr>
                  <td colSpan={7}>
                    <div className={styles.empty}>
                      <Tag size={30} />
                      <h3>No coupons found</h3>
                      <p>
                        Try changing your filters or create a new promotion.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                data.coupons.map((coupon) => (
                  <tr key={coupon.code}>
                    <td>
                      <button
                        className={styles.code}
                        onClick={() => setDetailsCode(coupon.code)}
                      >
                        {coupon.code}
                      </button>
                      <small>{coupon.name}</small>
                      <small>{coupon.applicableWebsites?.join(", ")}</small>
                    </td>
                    <td>
                      <StateBadge coupon={coupon} />
                    </td>
                    <td>
                      <DiscountLabel coupon={coupon} />
                      <small>{coupon.currency || "ALL"}</small>
                    </td>
                    <td>
                      {coupon.isAffiliateCode ? "Affiliate" : "Platform"}
                      <small>{coupon.partnerId || "Own promotion"}</small>
                    </td>
                    <td>
                      <strong>{coupon.redemptionCount ?? 0}</strong> /{" "}
                      {coupon.maxTotalRedemptions ?? "∞"}
                    </td>
                    <td>
                      {coupon.validUntil
                        ? new Date(coupon.validUntil).toLocaleDateString()
                        : "No expiry"}
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        <button
                          title="Copy code"
                          aria-label={`Copy ${coupon.code}`}
                          onClick={() => copy(coupon.code)}
                        >
                          <Copy size={16} />
                        </button>
                        <button
                          title="Edit coupon"
                          aria-label={`Edit ${coupon.code}`}
                          onClick={() => setEditor({ coupon })}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          title={coupon.isActive ? "Deactivate" : "Enable"}
                          aria-label={`${coupon.isActive ? "Deactivate" : "Enable"} ${coupon.code}`}
                          onClick={() => {
                            setActionError("");
                            setConfirm(coupon);
                          }}
                        >
                          <Power size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.note}>
        Usage slots include pending checkouts and completed redemptions. They
        are not a confirmed customer or purchase count.
      </p>
      <footer className={styles.pagination}>
        <span>{data?.total ?? 0} matching coupons</span>
        <div>
          <button
            aria-label="Previous coupon page"
            disabled={page <= 1 || loading}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            Page {page} of {Math.max(1, Math.ceil((data?.total || 0) / 20))}
          </span>
          <button
            aria-label="Next coupon page"
            disabled={loading || page * 20 >= (data?.total || 0)}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </footer>
      {editor && (
        <CouponEditor
          coupon={editor.coupon}
          onClose={() => setEditor(null)}
          onSaved={(_, message) => {
            setEditor(null);
            setNotice(message);
            refresh();
          }}
        />
      )}
      {detailsCode && (
        <CouponDetails
          code={detailsCode}
          onClose={() => setDetailsCode(null)}
          onEdit={(coupon) => {
            setDetailsCode(null);
            setEditor({ coupon });
          }}
        />
      )}
      {confirm && (
        <Dialog
          title={`${confirm.isActive ? "Deactivate" : "Enable"} ${confirm.code}?`}
          busy={saving}
          onClose={() => setConfirm(null)}
        >
          <div className={styles.detailBody}>
            <p>
              {confirm.isActive
                ? "This prevents new checkouts from using the code. Existing payment and commission history is retained."
                : "This enables the code. Its schedule, usage limit and other eligibility rules still apply."}
            </p>
            {actionError && (
              <p role="alert" className={styles.error}>
                {actionError}
              </p>
            )}
            <footer className={styles.actions}>
              <button disabled={saving} onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                className={styles.primary}
                disabled={saving}
                onClick={toggle}
              >
                {saving
                  ? "Saving…"
                  : confirm.isActive
                    ? "Deactivate coupon"
                    : "Enable coupon"}
              </button>
            </footer>
          </div>
        </Dialog>
      )}
    </section>
  );
}
