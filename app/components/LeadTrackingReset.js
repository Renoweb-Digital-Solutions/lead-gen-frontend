"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, X } from "lucide-react";
import { confirmLeadTrackingReset, previewLeadTrackingReset } from "../lib/api";
import styles from "./LeadTrackingReset.module.css";

export default function LeadTrackingReset({ disabled = false }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(7);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [theme, setTheme] = useState("light");
  const panel = useRef(null);
  const dialog = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  // # The native modal dialog traps focus, restores it to the opener, and lives
  // # above transformed export cards. A portal also keeps both page placements identical.
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setPreview(null);
    setError("");
    previewLeadTrackingReset(days)
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch((failure) => {
        if (!cancelled) setError(failure.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    // # Ignore a stale response if the user changes the period or closes the dialog.
    return () => {
      cancelled = true;
    };
  }, [open, days, refresh]);

  async function confirmReset() {
    if (!preview || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await confirmLeadTrackingReset(preview);
      setMessage(
        result.affected_leads
          ? `Tracking reset for ${result.affected_leads.toLocaleString()} leads. Previously delivered leads from this period may appear again in your next export.`
          : "No lead tracking was found for this period. Your search progress is unchanged.",
      );
      setOpen(false);
    } catch (failure) {
      setError(failure.message);
      // # Keep the exact UUID and dates after a failed or lost response. The backend
      // # can safely finish that operation; a new reset could target different leads.
      if (failure.status === 422) {
        setPreview(null);
      } else if (failure.status !== 409) {
        setPreview((current) => ({ ...current, pending: true }));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      ref={panel}
      className={styles.panel}
      aria-label="Main LeadGen lead tracking"
    >
      <div>
        <h3>Want to revisit previous leads?</h3>
        <p>
          Reset tracking for the last 7, 15, or 30 days across your main LeadGen searches.
        </p>
      </div>
      <button
        type="button"
        className={styles.trigger}
        disabled={disabled}
        onClick={() => {
          // # The portal sits outside each page's theme container; carry its theme
          // # explicitly so the confirmation remains readable in both appearances.
          setTheme(panel.current?.closest("[data-theme]")?.dataset.theme || "light");
          setMessage("");
          setOpen(true);
        }}
      >
        <RotateCcw size={15} aria-hidden="true" /> Reset lead tracking
      </button>
      {disabled && (
        <p className={styles.note}>Finish or cancel generation before resetting.</p>
      )}
      {message && (
        <p className={styles.message} role="status">{message}</p>
      )}
      {open && createPortal(
        <dialog
          ref={dialog}
          className={styles.dialog}
          data-theme={theme}
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          onCancel={(event) => {
            event.preventDefault();
            if (!saving) setOpen(false);
          }}
        >
          <div className={styles.heading}>
            <h2 id={titleId}>Reset lead tracking</h2>
            <button
              type="button"
              className={styles.close}
              aria-label="Close reset dialog"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p id={descriptionId}>
            Previously delivered leads tracked during this period may appear again.
            This applies across all your main LeadGen queries.
          </p>
          <label className={styles.label}>
            Tracking period
            <select
              value={preview?.days || days}
              disabled={saving || preview?.pending}
              onChange={(event) => {
                setPreview(null);
                setDays(Number(event.target.value));
              }}
            >
              <option value={7}>Last 7 days</option>
              <option value={15}>Last 15 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </label>
          {loading && <p role="status">Checking your tracking records...</p>}
          {preview && (
            <div className={styles.summary}>
              <strong>{preview.affected_leads.toLocaleString()} tracked leads</strong>
              <span>
                {new Date(preview.window_start).toLocaleString()}
                {" to "}
                {new Date(preview.window_end).toLocaleString()}
              </span>
              <span>Rolling {preview.days}-day period, shown in your local time.</span>
            </div>
          )}
          <p className={styles.warning}>
            This reset cannot be undone. Your searches will restart from the beginning
            if tracking is cleared. Older tracking and previous report history remain.
            This does not restore old CSV files or guarantee the same leads.
          </p>
          {preview?.pending && (
            <p role="status">
              A reset may already be pending. Retry it here to confirm completion
              before generating more leads.
            </p>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {error && !preview && !loading && (
            <button
              type="button"
              className={styles.trigger}
              onClick={() => setRefresh((value) => value + 1)}
            >
              Refresh preview
            </button>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.trigger}
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.confirm}
              disabled={saving || loading || !preview}
              onClick={confirmReset}
            >
              {saving
                ? "Resetting tracking..."
                : preview?.pending ? "Retry this reset" : "Reset tracking"}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </section>
  );
}
