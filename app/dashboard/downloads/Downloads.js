"use client";
/**
 * # Authenticated purchased-file library reached from checkout and receipt links.
 * No asset URL is stored or inferred here. One explicit download click asks the
 * backend to authorize ownership and issue a short-lived HTTPS link. Email query
 * selectors highlight a file but cannot consume its download allowance on load.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  ShieldCheck,
  Moon,
  Sun,
} from "lucide-react";
import { day as date } from "../../components/billing/format";
import { useAuth } from "../../lib/AuthContext";
import { useSessionState } from "../../hooks/useSessionState";
import {
  getPurchasedDownloads,
  getPurchasedDownloadLink,
} from "../../components/billing/checkoutApi";
import c from "../../checkout/Checkout.module.css";
import s from "./Downloads.module.css";

/** Read the account library and acquire at most one explicit link request at a time. */
function DownloadsContent({ selected, token, theme, toggleTheme }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  const live = useRef(false);
  const request = useRef(null);
  const downloading = useRef(false);
  useEffect(() => {
    live.current = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setItems([]);
    getPurchasedDownloads(token, controller.signal)
      .then((result) => {
        if (live.current)
          setItems(
            Array.isArray(result.entitlements) ? result.entitlements : [],
          );
      })
      .catch((failure) => {
        if (live.current && !controller.signal.aborted)
          setError(failure.message);
      })
      .finally(() => {
        if (live.current) setLoading(false);
      });
    return () => {
      live.current = false;
      controller.abort();
      request.current?.abort();
    };
  }, [refresh, token]);

  /** Follow one freshly issued HTTPS link; no auto-download, background prefetch or retry. */
  async function download(item) {
    if (downloading.current) return;
    downloading.current = true;
    setBusy(item.entitlementId);
    setDownloadError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await getPurchasedDownloadLink(
        token,
        item.entitlementId,
        controller.signal,
      );
      const url = new URL(result.downloadUrl);
      if (url.protocol !== "https:" || url.username || url.password)
        throw new Error(
          "The file link could not be validated. Try again from your library.",
        );
      if (!live.current) return;
      // # A native link avoids popup blockers after async work. noreferrer keeps
      // signed URL access independent of the private library's query selectors.
      const link = document.createElement("a");
      link.href = url.href;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.referrerPolicy = "no-referrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (failure) {
      if (live.current && !controller.signal.aborted)
        setDownloadError(failure.message);
    } finally {
      downloading.current = false;
      if (live.current) setBusy("");
    }
  }
  return (
    <div className={c.shell} data-theme={theme}>
      <header className={c.header}>
        <Link className={c.brand} href="/settings">
          simpleads<span>.</span>
          <small>YOUR DOWNLOADS</small>
        </Link>
        <div className={c.headerActions}>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>
      <main className={c.main}>
        <Link href="/settings" className={c.back}>
          <ArrowLeft size={15} /> Back to billing
        </Link>
        <div className={c.intro}>
          <span className={c.eyebrow}>
            <FolderOpen size={14} /> YOUR DIGITAL SHELF
          </span>
          <h1>
            Good things.
            <br />
            <em>All in one place.</em>
          </h1>
          <p>
            The digital resources you purchased with your plan, ready when you
            are.
          </p>
        </div>
        {downloadError && (
          <p className={c.error} role="alert">
            {downloadError}
          </p>
        )}
        {loading ? (
          <div className={s.empty}>
            <Loader2 className={c.spin} size={28} />
            <p>Opening your library…</p>
          </div>
        ) : error ? (
          <div className={s.empty}>
            <p role="alert">{error}</p>
            <button
              className={c.primary}
              onClick={() => setRefresh((value) => value + 1)}
            >
              Refresh library
            </button>
            <Link href="/?login=true">Sign in</Link>
          </div>
        ) : !items.length ? (
          <div className={s.empty}>
            <FolderOpen size={40} strokeWidth={1.2} />
            <h2>A little space for what’s next.</h2>
            <p>
              Your purchased resources will appear here after payment is
              confirmed.
            </p>
            <Link href="/settings">
              Explore your plan options <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <div className={s.grid}>
            {items.map((item) => (
              <article
                key={item.entitlementId}
                className={`${s.card} ${selected === item.entitlementId ? s.highlighted : ""}`}
              >
                <div className={s.file}>
                  <FileText size={33} strokeWidth={1.3} />
                  <span>{item.fileType || "FILE"}</span>
                </div>
                <div className={s.copy}>
                  <span className={c.eyebrow}>IN YOUR COLLECTION</span>
                  <h2>
                    {item.productName || item.productId || "Digital resource"}
                  </h2>
                  {item.grantedAt && <p>Added {date(item.grantedAt)}</p>}
                  <button
                    disabled={Boolean(busy)}
                    onClick={() => download(item)}
                  >
                    {busy === item.entitlementId ? (
                      <Loader2 size={15} className={c.spin} />
                    ) : (
                      <Download size={15} />
                    )}{" "}
                    {busy === item.entitlementId
                      ? "Preparing link…"
                      : "Download file"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
        <footer className={c.footer}>
          <ShieldCheck size={15} />
          <span>Private to your account. File links are temporary.</span>
        </footer>
      </main>
    </div>
  );
}

/** # Unmount private file state immediately when the authenticated account changes. */
export default function Downloads({ selected }) {
  const { token, isInitializing } = useAuth();
  const [isDark, setIsDark] = useSessionState("renoweb-theme-dark", false);
  const theme = isDark ? "dark" : "light";
  if (isInitializing || !token)
    return (
      <main className={c.shell} data-theme={theme}>
        <div className={c.empty}>
          <ShieldCheck size={32} />
          <h1>
            {isInitializing
              ? "Opening your library"
              : "Your library is private"}
          </h1>
          <p>Sign in to the account used for your purchase.</p>
          {!isInitializing && <Link href="/?login=true">Sign in</Link>}
        </div>
      </main>
    );
  return (
    <DownloadsContent
      key={token}
      token={token}
      selected={selected}
      theme={theme}
      toggleTheme={() => setIsDark((value) => !value)}
    />
  );
}
