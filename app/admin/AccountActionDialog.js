"use client";

import { useEffect, useRef, useState } from "react";
import { Ban, Unlock } from "lucide-react";
import styles from "./admin.module.css";

export default function AccountActionDialog({
  user,
  busy,
  error,
  onClose,
  onConfirm,
}) {
  const dialog = useRef(null);
  const [reason, setReason] = useState("");
  const restoring = user.is_suspended;

  useEffect(() => {
    // # Native modality supplies focus trapping, focus restoration and Escape
    // # behavior. Account mutations stay behind the existing protected APIs.
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="account-action-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(reason.trim());
        }}
      >
        <div className={styles.dialogBody}>
          <span className={styles.metricIcon}>
            {restoring ? <Unlock size={19} /> : <Ban size={19} />}
          </span>
          <h2 id="account-action-title">
            {restoring ? "Restore" : "Suspend"} account access?
          </h2>
          <p>
            {restoring
              ? `${user.username} will be able to use the platform again.`
              : `${user.username} will be prevented from starting new searches.${user.email ? " The account will receive an email explaining the reason." : ""}`}
          </p>
          {!restoring && (
            <>
              <label htmlFor="suspension-reason">Reason for suspension</label>
              <textarea
                id="suspension-reason"
                autoFocus
                required
                value={reason}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Explain why access is being suspended…"
              />
            </>
          )}
          {error && (
            <p className={styles.error} role="alert" style={{ marginTop: 15 }}>
              {error}
            </p>
          )}
        </div>
        <div className={styles.dialogActions}>
          <button
            type="button"
            className={styles.button}
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`${styles.primaryButton} ${restoring ? "" : styles.dangerButton}`}
            disabled={busy || (!restoring && !reason.trim())}
          >
            {busy
              ? "Updating access…"
              : restoring
                ? "Restore access"
                : "Suspend account"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
