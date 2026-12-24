"use client";

// # Feedback observes the existing run lifecycle without blocking pipeline work.
import usePipelineFeedback from "../../hooks/usePipelineFeedback";

// # Analytics metadata is allowlisted; search text and result contents are never captured.
import { trackInteraction } from "../../lib/interactionAnalytics";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Loader2,
  Camera,
  Link as LinkIcon,
  X,
  ArrowRight,
  Minus,
  Plus,
} from "lucide-react";
import InstagramResultsBottomSheet, {
  PEEK_PX,
} from "./InstagramResultsBottomSheet";
import RippleArrivalSignal from "../gmaps/RippleArrivalSignal";
import { extractInstagramLeads } from "../../lib/api";
import { useSessionState } from "../../hooks/useSessionState";
import { useAuth } from "../../lib/AuthContext";
import InstagramFiltersPanel, {
  DEFAULT_INSTAGRAM_FILTERS,
} from "./InstagramFiltersPanel";
import PipelineCreditEstimate from "../PipelineCreditEstimate";
import LiveSieve from "./LiveSieve";

const MIN_LEADS = 10;
const MAX_LEADS = 500;
const LEAD_STEP = 10;

// # "recent_comments" reads a profile's latest posts and collects their
// # commenters; unlike follower lists it is not capped for verified accounts.
const SOURCES = [
  {
    id: "followers",
    label: "Followers",
    target: "Profile URL",
    placeholder: "https://www.instagram.com/username",
  },
  {
    id: "followings",
    label: "Followings",
    target: "Profile URL",
    placeholder: "https://www.instagram.com/username",
  },
  {
    id: "recent_comments",
    label: "Recent commenters",
    target: "Profile URL",
    placeholder: "https://www.instagram.com/username",
  },
  {
    id: "comments",
    label: "Post commenters",
    target: "Post URL",
    placeholder: "https://www.instagram.com/p/...",
  },
];

const clampLeads = (value) =>
  Math.min(MAX_LEADS, Math.max(MIN_LEADS, parseInt(value) || 50));

function usernameFromTarget(target, sourceType) {
  const clean = (target || "").trim();
  if (!clean || sourceType === "comments") return null;
  const handle = clean.includes("instagram.com")
    ? clean.split("?")[0].replace(/\/+$/, "").split("/").pop()
    : clean;
  return handle.replace(/^@/, "") || null;
}

function flattenRow(row) {
  const flat = { ...row };
  if (flat.contact_info) {
    Object.entries(flat.contact_info).forEach(([k, v]) => (flat[k] = v));
    delete flat.contact_info;
  }
  if (flat.metrics) {
    Object.entries(flat.metrics).forEach(([k, v]) => (flat[k] = v));
    delete flat.metrics;
  }
  if (Array.isArray(flat.matched_keywords))
    flat.matched_keywords = flat.matched_keywords.join(", ");
  delete flat.match_method; // # Internal detail; older saved runs may still carry it.
  return flat;
}

// # Short rule descriptions shown under each gate; null means the gate is off.
function gateRulesFor(filters) {
  const compact = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));
  const quality = [
    filters.min_posts ? `${filters.min_posts}+ posts` : null,
    filters.max_followers !== null && filters.max_followers !== undefined
      ? `${compact(filters.min_followers || 0)}–${compact(filters.max_followers)} followers`
      : filters.min_followers
        ? `${compact(filters.min_followers)}+ followers`
        : null,
    filters.exclude_private ? "public" : null,
    filters.require_bio ? "has bio" : null,
  ].filter(Boolean);
  const ideal = filters.ideal_lead.trim() && filters.use_ai;
  const targeting = filters.keywords.length > 0 || ideal;
  return {
    quality: quality.length ? quality.join(" · ") : null,
    bots: filters.hide_bots
      ? "Follow-farms · spam bios · empty accounts"
      : null,
    target: targeting
      ? [
          filters.keywords.slice(0, 4).join(", "),
          ideal ? "your description" : null,
          filters.use_ai ? "AI match" : "exact keywords",
        ]
          .filter(Boolean)
          .join(" · ")
      : null,
  };
}

export default function InstagramView() {
  const { isSuspended } = useAuth();
  // ─── Search Form State ───────────────────────────────────
  const [sourceType, setSourceType] = useSessionState(
    "instagram-source-type",
    "followers",
  );
  const [target, setTarget] = useSessionState("instagram-target", "");
  const [maxItems, setMaxItems] = useSessionState("instagram-max-items", 50);
  const [storedFilters, setStoredFilters] = useSessionState(
    "instagram-filters",
    DEFAULT_INSTAGRAM_FILTERS,
  );
  // # Merge with defaults so sessions saved before a new setting existed still work.
  const filters = { ...DEFAULT_INSTAGRAM_FILTERS, ...(storedFilters || {}) };
  const updateFilters = (patch) => setStoredFilters({ ...filters, ...patch });
  const source = SOURCES.find((s) => s.id === sourceType) || SOURCES[0];

  // ─── Search State ────────────────────────────────────────
  const [isSearching, setIsSearching] = useState(false);
  usePipelineFeedback("instagram", isSearching);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [resultData, setResultData] = useSessionState(
    "instagram-results",
    null,
  );
  const [runSummary, setRunSummary] = useSessionState(
    "instagram-summary",
    null,
  );
  const [rejectedData, setRejectedData] = useSessionState(
    "instagram-rejected",
    [],
  );
  const [live, setLive] = useState(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [activity, setActivity] = useSessionState("instagram-activity", []);
  const startedAtRef = useRef(0);
  const [runTarget, setRunTarget] = useState(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState("qualified");

  const wsRef = useRef(null);

  // Cleanup WebSocket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  // # Real backend progress lines, stamped with time since the run started.
  const logActivity = (text) => {
    if (!text) return;
    const secs = Math.max(
      0,
      Math.round((Date.now() - startedAtRef.current) / 1000),
    );
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
    setActivity((prev) =>
      prev.length && prev[prev.length - 1].text === text
        ? prev
        : [...prev, { time, text }],
    );
  };

  // ─── Search Handler ──────────────────────────────────────
  const handleSearch = async () => {
    if (!target.trim()) {
      setErrorMsg(
        `Please provide a ${source.target.toLowerCase()} (e.g. ${source.placeholder}).`,
      );
      return;
    }
    if (
      filters.max_followers !== null &&
      filters.max_followers < filters.min_followers
    ) {
      setErrorMsg("Max followers must be at least the minimum followers.");
      return;
    }
    const leadCount = clampLeads(maxItems);
    setMaxItems(leadCount);

    // # Track validated submission without awaiting analytics or changing pipeline inputs.
    trackInteraction("run_submitted", "instagram", {
      settings: { source_type: sourceType, result_limit: leadCount },
    });
    setIsSearching(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setResultData(null);
    setRunSummary(null);
    setRejectedData([]);
    setLive({ funnel: null, qualified: 0, requested: leadCount });
    setStatusMessage("Starting…");
    startedAtRef.current = Date.now();
    setActivity([{ time: "0:00", text: "Search started." }]);
    setRunTarget(usernameFromTarget(target, sourceType));
    setIsSheetOpen(false);
    setSheetTab("qualified");

    try {
      const jobData = await extractInstagramLeads({
        source_type: sourceType,
        target: target.trim(),
        max_items: leadCount,
        filters: { ...filters, ideal_lead: filters.ideal_lead.trim() },
      });

      // # Refresh spendable credits as soon as the server reserves this run.
      window.dispatchEvent(new Event("simpleads:credits-changed"));
      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsHost = process.env.NEXT_PUBLIC_API_URL
        ? process.env.NEXT_PUBLIC_API_URL.replace(/^https?:\/\//, "")
        : window.location.host;
      const ws = new WebSocket(`${wsProtocol}//${wsHost}${jobData.ws_url}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          // # Every job snapshot carries live funnel counts for the sieve.
          if (msg.live) setLive(msg.live);
          if (
            msg.message &&
            !["completed", "failed", "cancelled"].includes(msg.status)
          ) {
            setStatusMessage(msg.message);
          }
          logActivity(msg.message);
          if (["completed", "failed", "cancelled"].includes(msg.status)) {
            window.dispatchEvent(new Event("simpleads:credits-changed"));
          }

          if (msg.status === "completed") {
            ws.close();
            try {
              const result = msg.data || {};
              const rows = (
                Array.isArray(result)
                  ? result
                  : result.dataset || result.results || result.data || []
              ).map(flattenRow);
              const summary = Array.isArray(result)
                ? null
                : result.summary || null;
              setResultData(rows);
              setRunSummary(summary);
              setRejectedData(
                Array.isArray(result?.rejected) ? result.rejected : [],
              );
              if (rows.length > 0) {
                setSuccessMsg(
                  summary?.filters_applied
                    ? `Delivered ${rows.length} of ${summary.requested} requested leads (checked ${summary.total_scanned} profiles).`
                    : `Extracted ${rows.length} Instagram leads!`,
                );
              }
            } catch (err) {
              setErrorMsg(
                err.message || "Failed to process final Instagram leads.",
              );
            } finally {
              setIsSearching(false);
            }
          } else if (msg.status === "failed") {
            ws.close();
            setErrorMsg(msg.message || msg.error || "Instagram search failed.");
            setIsSearching(false);
          } else if (msg.status === "cancelled") {
            ws.close();
            setErrorMsg("Job cancelled.");
            setIsSearching(false);
          }
        } catch (err) {
          console.error("WS Message Error:", err);
        }
      };

      ws.onerror = () => {
        ws.close();
        setErrorMsg("WebSocket connection error occurred.");
        logActivity("Lost connection to the server.");
        setIsSearching(false);
      };
    } catch (err) {
      window.dispatchEvent(new Event("simpleads:credits-changed"));
      if (err.message === "Failed to fetch") {
        setErrorMsg(
          "We couldn't reach the search service right now. Please check your internet connection and try again in a moment.",
        );
      } else {
        setErrorMsg(
          err.message || "Failed to extract Instagram leads. Please try again.",
        );
      }
      setIsSearching(false);
    }
  };

  const handleAbort = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "abort" }));
      setErrorMsg("Cancelling search... Please wait.");
    }
  };

  const handleExportCsv = (rows = resultData, kind = "leads") => {
    if (!rows || rows.length === 0) return;
    try {
      const headers = Object.keys(rows[0]);
      const csvContent = [
        headers.join(","),
        ...rows.map((row) =>
          headers
            .map((h) => {
              let val = row[h];
              if (val === null || val === undefined) val = "";
              if (typeof val === "object") val = JSON.stringify(val);
              return `"${val.toString().replace(/"/g, '""')}"`;
            })
            .join(","),
        ),
      ].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `instagram_${sourceType}_${kind}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg("CSV Export failed: " + err.message);
    }
  };

  // ─── Sieve state ─────────────────────────────────────────
  const phase = isSearching ? "running" : runSummary ? "done" : "idle";
  const sieveFunnel =
    phase === "running"
      ? live?.funnel
      : phase === "done"
        ? runSummary?.funnel
        : null;
  const sieveQualified =
    phase === "running"
      ? live?.qualified || 0
      : phase === "done"
        ? runSummary?.delivered || 0
        : 0;
  const sieveRequested =
    phase === "running"
      ? live?.requested
      : phase === "done"
        ? runSummary?.requested
        : clampLeads(maxItems);
  const sieveTarget =
    phase === "done"
      ? runSummary?.target_username || runTarget
      : phase === "running"
        ? runTarget
        : usernameFromTarget(target, sourceType);
  const leadCount = parseInt(maxItems) || MIN_LEADS;

  return (
    <div className="rw-main-content w-full relative min-h-screen pb-20">
      {/* Page header */}
      <div className="mb-6 animate-[rw-fadeInUp_0.3s_ease-out] flex items-center gap-3">
        <div className="w-11 h-11 bg-pink-500/10 rounded-xl flex items-center justify-center border border-pink-500/20 text-pink-600 shrink-0">
          <Camera className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-brand-dark m-0 tracking-tight font-display">
            Instagram Lead Finder
          </h1>
          <p className="text-sm text-gray-500 m-0">
            Find real, qualified people in any account&apos;s audience.
          </p>
        </div>
      </div>

      {/* Alerts */}
      <AnimatePresence>
        {errorMsg && (
          <motion.div
            key="error-alert"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="mb-5 p-4 bg-red-50/80 backdrop-blur border border-red-200 rounded-xl shadow-sm flex items-start gap-3 relative"
          >
            <div className="mt-0.5 bg-red-100 text-red-600 p-1 rounded-full shrink-0">
              <X className="w-4 h-4" />
            </div>
            <div className="pr-6">
              <h4 className="text-sm font-bold text-red-800 m-0">Error</h4>
              <p className="text-sm text-red-700 mt-1 mb-0">{errorMsg}</p>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              aria-label="Dismiss"
              className="absolute top-4 right-4 text-red-400 hover:text-red-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
        {successMsg && !isSearching && (
          <motion.div
            key="success-alert"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="mb-5 p-4 bg-emerald-50/80 backdrop-blur border border-emerald-200 rounded-xl shadow-sm flex items-start gap-3 relative"
          >
            <div className="mt-0.5 bg-emerald-100 text-emerald-600 p-1 rounded-full shrink-0">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div className="pr-6">
              <h4 className="text-sm font-bold text-emerald-800 m-0">
                Success
              </h4>
              <p className="text-sm text-emerald-700 mt-1 mb-0">{successMsg}</p>
            </div>
            <button
              onClick={() => setSuccessMsg(null)}
              aria-label="Dismiss"
              className="absolute top-4 right-4 text-emerald-400 hover:text-emerald-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Source bar ───────────────────────────────────────── */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        aria-label="Source"
        className="mb-5 bg-surface rounded-2xl border border-border shadow-sm p-4 lg:p-5"
      >
        <div className="flex flex-wrap items-end gap-3 lg:gap-4">
          <div className="flex flex-col gap-1.5 max-w-full">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-gray-500">
              Source
            </span>
            <div
              role="radiogroup"
              aria-label="Source"
              data-analytics-control="source_type"
              className="flex flex-wrap bg-[var(--rw-surface-hover)] border border-border rounded-xl p-1 gap-0.5"
            >
              {SOURCES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={sourceType === s.id}
                  disabled={isSearching}
                  onClick={() => setSourceType(s.id)}
                  className={`px-3 py-2 rounded-lg text-[13px] transition-all disabled:cursor-not-allowed ${
                    sourceType === s.id
                      ? "bg-surface text-brand-blue font-bold shadow-sm"
                      : "text-gray-500 font-semibold hover:text-brand-dark"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 flex-[1_1_280px] min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-gray-500">
              {source.target}
            </span>
            <span className="relative">
              <LinkIcon className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !isSearching && !isSuspended)
                    handleSearch();
                }}
                placeholder={source.placeholder}
                className="w-full h-[46px] pl-10 pr-4 text-sm bg-surface border border-border rounded-xl focus:outline-none focus:border-brand-sky focus:ring-4 focus:ring-brand-sky/10 transition-all hover:border-brand-sky/40 text-brand-dark font-medium placeholder:text-gray-400"
              />
            </span>
          </label>

          <div className="flex flex-col gap-1.5">
            <span
              id="ig-leads-label"
              className="text-[11px] font-bold uppercase tracking-[0.06em] text-gray-500"
            >
              Leads to deliver
            </span>
            <div className="flex items-center h-[46px] border border-border rounded-xl overflow-hidden bg-surface">
              <button
                type="button"
                aria-label="Fewer leads"
                onClick={() => setMaxItems(clampLeads(leadCount - LEAD_STEP))}
                className="w-11 h-full flex items-center justify-center text-gray-500 hover:bg-[var(--rw-surface-hover)]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                data-analytics-control="result_limit"
                aria-labelledby="ig-leads-label"
                type="number"
                value={maxItems}
                min={MIN_LEADS}
                max={MAX_LEADS}
                onChange={(e) => setMaxItems(e.target.value)}
                onBlur={(e) => setMaxItems(clampLeads(e.target.value))}
                className="w-16 h-full text-center font-bold text-[15px] text-brand-dark bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                aria-label="More leads"
                onClick={() => setMaxItems(clampLeads(leadCount + LEAD_STEP))}
                className="w-11 h-full flex items-center justify-center text-gray-500 hover:bg-[var(--rw-surface-hover)]"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            {isSearching && (
              <button
                type="button"
                data-analytics-action="cancel_search"
                onClick={handleAbort}
                className="h-[46px] px-4 rounded-xl text-white font-bold text-[14px] flex items-center gap-1.5 bg-red-500 hover:bg-red-600 transition-colors"
              >
                <X className="w-4 h-4" /> Abort
              </button>
            )}
            <button
              type="button"
              data-analytics-action="start_search"
              onClick={handleSearch}
              disabled={isSearching || isSuspended}
              title={isSuspended ? "Account suspended" : ""}
              className="h-[46px] px-6 rounded-xl text-white font-bold text-[15px] flex items-center gap-2 bg-pink-600 hover:bg-pink-700 disabled:bg-pink-400 disabled:cursor-not-allowed transition-colors min-w-[150px] justify-center"
            >
              {isSearching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Finding…
                </>
              ) : isSuspended ? (
                "Account Suspended"
              ) : (
                <>
                  Find leads <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
        <p className="text-[12px] text-gray-500 mt-3 mb-0">
          {MIN_LEADS}–{MAX_LEADS} leads. Extra profiles are scanned so this many
          can pass your filters.
          {sourceType === "recent_comments" &&
            " Commenters are collected from the account's latest 12 posts."}
        </p>
        {/* # Small qualified targets still use Instagram's existing minimum-50 billing rule. */}
        <PipelineCreditEstimate
          operation="INSTAGRAM_SCRAPER"
          resultCount={Math.max(50, clampLeads(maxItems))}
          minResults={50}
          maxResults={MAX_LEADS}
          resultLabel="leads"
          options={[source.label]}
          unitLabel="leads"
        />
        <p className="mt-2 text-sm text-gray-500">
          Non-empty runs have a minimum charge of 50 leads. Empty runs release
          the reserved credits.
        </p>
      </motion.section>

      {/* ── Filters + Live sieve ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-5 items-start">
        <InstagramFiltersPanel filters={filters} onChange={updateFilters} />
        <LiveSieve
          phase={phase}
          targetUsername={sieveTarget}
          funnel={sieveFunnel}
          qualified={sieveQualified}
          requested={sieveRequested}
          statusMessage={statusMessage}
          gateRules={gateRulesFor(filters)}
          summary={phase === "done" ? runSummary : null}
          activity={activity}
          rejectedCount={rejectedData?.length || 0}
          onViewRejected={() => {
            setSheetTab("rejected");
            setIsSheetOpen(true);
          }}
          onOpenResults={() => {
            setSheetTab("qualified");
            setIsSheetOpen(true);
          }}
          onUseRecentCommenters={() => {
            setSourceType("recent_comments");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>

      {/* ── Results Delivery System ───────────────────────────── */}
      {!isSearching && (resultData?.length > 0 || rejectedData?.length > 0) && (
        <>
          {resultData?.length > 0 && <RippleArrivalSignal isActive={true} />}
          <InstagramResultsBottomSheet
            isOpen={isSheetOpen}
            onOpen={() => setIsSheetOpen(true)}
            onClose={() => setIsSheetOpen(false)}
            onExport={handleExportCsv}
            data={resultData || []}
            rejected={rejectedData || []}
            tab={sheetTab}
            onTabChange={setSheetTab}
            peek
          />
          {/* # Reserve room for the closed results bar so it never covers the page. */}
          <div aria-hidden="true" style={{ height: PEEK_PX }} />
        </>
      )}
    </div>
  );
}
