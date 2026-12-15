"use client";
/**
 * # Quota-aware customer invoice action for history and payment success pages.
 * Mounted views never fetch links: only deliberate clicks consume backend quota.
 * A synchronous request lock, shared per-invoice cooldown and cross-tab timestamp
 * reduce accidental requests. These UX controls are not security boundaries:
 * FastAPI verifies ownership and the service atomically enforces the daily limit.
 * Signed URLs stay in component memory only and are cleared on account changes.
 */
import { useEffect, useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { getInvoiceDownloadLink } from "./checkoutApi";
import { useAuth } from "@/app/lib/AuthContext";
import s from "./InvoiceDownload.module.css";

// # Shared within this tab; storage contains only retry timestamps and limit state,
// never tokens, invoices, customer data, or signed URLs. Storage is best-effort.
const pending = new Set();
const guards = new Map();
const COOLDOWN_MS = 15000;
function readGuard(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (Number.isFinite(stored?.until)) return stored;
  } catch {
    /* # Private browsing may deny storage; in-memory guards still apply. */
  }
  return guards.get(key) || { until: 0, limited: false };
}
function saveGuard(key, guard) {
  guards.set(key, guard);
  try {
    localStorage.setItem(key, JSON.stringify(guard));
  } catch {
    /* # Optional cross-tab coordination only. */
  }
}
/** Next calendar midnight in IST, matching the service's daily quota date. */
function nextIndiaDay() {
  const offset = 330 * 60000;
  const date = new Date(Date.now() + offset);
  date.setUTCHours(24, 0, 0, 0);
  return date.getTime() - offset;
}

/** Download an owned invoice; prevent row selection when embedded in history. */
export default function InvoiceDownload({ paymentReference, compact = false }) {
  const { token } = useAuth();
  const key = `simpleads-invoice-retry:${paymentReference}`;
  const [clock, setClock] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(null);
  const cached = useRef(null);
  useEffect(() => {
    setBusy(false);
    setError("");
    cached.current = null;
    setClock(Date.now());
    // # Auth expiry/cross-tab switches abort old-account work before it can
    // open a private signed URL. The timer updates labels, never makes requests.
    const clear = () => {
      request.current?.abort();
      cached.current = null;
    };
    const storage = (event) => {
      if (event.key === "renoweb_jwt") clear();
    };
    window.addEventListener("auth-expired", clear);
    window.addEventListener("storage", storage);
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => {
      clear();
      clearInterval(timer);
      window.removeEventListener("auth-expired", clear);
      window.removeEventListener("storage", storage);
    };
  }, [key, token]);
  const guard = clock ? readGuard(key) : { until: 0 };
  const seconds = Math.max(0, Math.ceil((guard.until - clock) / 1000));
  const limited = guard.limited && seconds > 0;

  /** Request once, or reuse an unexpired in-memory URL without another quota write. */
  async function download(event) {
    event.stopPropagation();
    if (
      request.current ||
      pending.has(key) ||
      readGuard(key).until > Date.now()
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    pending.add(key);
    saveGuard(key, { until: Date.now() + COOLDOWN_MS, limited: false });
    setClock(Date.now());
    setBusy(true);
    setError("");
    try {
      let link = cached.current;
      if (!link || link.expiresAt <= Date.now() + 3000) {
        const requestedAt = Date.now();
        const data = await getInvoiceDownloadLink(
          token,
          paymentReference,
          controller.signal,
        );
        const url = new URL(data.downloadUrl);
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          url.hash ||
          !Number.isInteger(data.expiresInSeconds) ||
          data.expiresInSeconds < 1 ||
          data.expiresInSeconds > 300
        )
          throw new Error("The invoice download link is invalid.");
        // # Measure expiry from before the request so network latency cannot
        // extend the signed URL lifetime. Never persist URLs
        // in storage or silently refresh an expired link (that consumes quota).
        link = {
          url: url.href,
          expiresAt: requestedAt + data.expiresInSeconds * 1000 - 3000,
        };
        cached.current = link;
      }
      if (controller.signal.aborted) return;
      if (link.expiresAt <= Date.now())
        throw new Error(
          "The link expired before it could open. Please wait, then request another link.",
        );
      const anchor = document.createElement("a");
      // # R2 signs Content-Disposition: attachment. Follow the link directly
      // rather than opening an async popup that the browser might block.
      anchor.href = link.url;
      anchor.rel = "noopener noreferrer";
      anchor.referrerPolicy = "no-referrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.code === "INVOICE_DOWNLOAD_LIMIT_REACHED") {
        cached.current = null;
        saveGuard(key, { until: nextIndiaDay(), limited: true });
      }
      setError(
        failure.message ||
          "The link could not be confirmed. Wait before trying again; a request may already have counted.",
      );
    } finally {
      pending.delete(key);
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) {
          setBusy(false);
          setClock(Date.now());
        }
      }
    }
  }
  return (
    <div
      className={`${s.action} ${compact ? s.compact : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={download}
        disabled={!clock || busy || seconds > 0}
        aria-busy={busy}
        title={
          limited
            ? "Daily invoice download limit reached"
            : seconds > 0
              ? `Please wait ${seconds} seconds`
              : "Download invoice PDF"
        }
        aria-label={
          limited
            ? "Daily invoice download limit reached"
            : seconds > 0
              ? `Download invoice available in ${seconds} seconds`
              : "Download invoice PDF"
        }
      >
        {busy ? <LoaderCircle size={16} /> : <Download size={16} />}
        {compact
          ? busy
            ? "..."
            : limited
              ? "Limit"
              : seconds > 0
                ? `${seconds}s`
                : "PDF"
          : busy
            ? "Preparing link..."
            : limited
              ? "Daily limit reached"
              : seconds > 0
                ? `Wait ${seconds}s`
                : "Download invoice PDF"}
      </button>
      {!compact && (
        <span className={s.note} aria-live="polite">
          {limited
            ? "Try again after midnight IST."
            : seconds > 0
              ? "Please wait before downloading again."
              : "Secure link; daily limits apply."}
        </span>
      )}
      {error && (
        <span className={s.error} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
