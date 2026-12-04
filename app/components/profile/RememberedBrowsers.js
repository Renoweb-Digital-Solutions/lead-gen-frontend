"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../../lib/AuthContext";
import styles from "./ProfileLogbook.module.css";

export default function RememberedBrowsers() {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function revoke() {
    if (busy || !token) return;
    setBusy(true);
    setMessage("");
    try {
      // # Revoke server-side records for every browser, including lost devices.
      // # Keep the current session usable; the next Google sign-in requires OTP.
      const response = await fetch("/api/identity/devices/revoke", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: "{}",
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          typeof result.detail === "string"
            ? result.detail
            : "Could not revoke remembered browsers.",
        );
      setMessage(result.message);
    } catch (error) {
      setMessage(
        error.message || "Could not revoke remembered browsers. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={styles.vault}
      aria-labelledby="remembered-browsers-title"
    >
      <ShieldCheck size={21} strokeWidth={1.5} />
      <div>
        <p className={styles.eyebrow}>REMEMBERED BROWSERS</p>
        <h2 id="remembered-browsers-title">Control trusted access</h2>
        <p>
          Browsers you remember can skip email codes after Google sign-in for up
          to 30 days. Revoke them if a device is shared or lost.
        </p>
        <button type="button" onClick={revoke} disabled={busy || !token}>
          {busy ? "Revoking…" : "Forget all remembered browsers"}
        </button>
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
