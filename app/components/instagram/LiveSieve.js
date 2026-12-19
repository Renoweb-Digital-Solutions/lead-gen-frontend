"use client";

import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Eye, Table2, MessageCircle } from "lucide-react";
import ActivityLog from "./ActivityLog";

/**
 * Component: LiveSieve
 *
 * WHAT IT DOES:
 * The Instagram page's right panel. Profiles drop from the target account
 * through one gate per filter (quality, bots, target); rejected ones peel off
 * in the colour of the gate that caught them and qualified ones land in the
 * counter. Counts come live from the backend job snapshot (`live.funnel`), so
 * the panel is both the progress view and the final funnel.
 *
 * PROPS RECEIVED:
 * - `phase` ("idle" | "running" | "done")
 * - `targetUsername` (String): handle shown at the top.
 * - `funnel` (Object|null): backend funnel counts; `qualified`, `requested` (Number).
 * - `statusMessage` (String): latest backend progress message while running.
 * - `gateRules` ({ quality, bots, target }): one-line summaries; null = gate off.
 * - `summary` (Object|null): final backend summary (phase "done").
 * - `rejectedCount` (Number), `onViewRejected`, `onOpenResults` (Function)
 * - `onUseRecentCommenters` (Function|null): offered when a follower list was capped.
 * - `activity` (Array<{ time, text }>): backend progress messages for the log.
 */

const NEUTRAL = "#94a3c8";
const GATES = [
  { key: "quality", name: "Quality", color: "#f59e0b", lineY: 142 },
  { key: "bots", name: "Bot check", color: "#f87171", lineY: 232 },
  { key: "target", name: "Target", color: "#a78bfa", lineY: 322 },
];
const START_Y = 96;
const BUCKET_Y = 372;
// # Fate of each falling dot; a repeating mix that reads as "most get filtered".
const PLAN = ["pass", "quality", "bots", "quality", "target", "pass", "quality", "target", "bots", "pass", "quality", "target", "quality", "pass"];

function Particle({ fate, index, gatesOn }) {
  // # A gate that is switched off lets its dots through to the next stage.
  const gate = GATES.find((g) => g.key === fate && gatesOn[g.key]);
  const stopY = (gate ? gate.lineY : BUCKET_Y) - START_Y;
  const endColor = gate ? gate.color : "#22c55e";
  const side = index % 2 === 0 ? -1 : 1;
  const x0 = ((index * 37) % 120) - 60;
  return (
    <motion.span
      aria-hidden="true"
      className="absolute w-2.5 h-2.5 rounded-full"
      style={{ top: START_Y, left: `calc(50% + ${x0}px)` }}
      initial={{ opacity: 0 }}
      animate={{
        y: gate ? [0, 12, stopY, stopY + 46] : [0, 12, stopY - 12, stopY],
        x: gate ? [0, 0, 0, side * 170] : [0, 0, 0, 0],
        opacity: [0, 1, 1, 0],
        backgroundColor: [NEUTRAL, NEUTRAL, endColor, endColor],
      }}
      transition={{ duration: 3.6, times: [0, 0.08, 0.62, 1], repeat: Infinity, delay: index * 0.26, ease: "easeInOut" }}
    />
  );
}

export default function LiveSieve({
  phase,
  targetUsername,
  funnel,
  qualified = 0,
  requested,
  statusMessage,
  gateRules,
  summary,
  rejectedCount = 0,
  onViewRejected,
  onOpenResults,
  onUseRecentCommenters,
  activity = [],
}) {
  const reduceMotion = useReducedMotion();
  const gatesOn = { quality: !!gateRules.quality, bots: !!gateRules.bots, target: !!gateRules.target };
  const hasCounts = phase !== "idle" && funnel;
  const counts = {
    quality: hasCounts ? (funnel.failed_quality || 0) + (funnel.unavailable || 0) : null,
    bots: hasCounts ? funnel.flagged_bots || 0 : null,
    target: hasCounts ? funnel.failed_target || 0 : null,
  };
  const collected = funnel?.handles_collected;
  const pct = requested ? Math.min(100, Math.round((qualified / requested) * 100)) : 0;
  const shortfall = phase === "done" && summary && summary.delivered < summary.requested;
  const cappedFollowers = shortfall && summary.source_exhausted && ["followers", "followings"].includes(summary.source_type);
  const handle = targetUsername ? `@${targetUsername}` : "Your target";
  // # Point at the gate that actually removed the most, instead of generic advice.
  const topGate = GATES.filter((g) => gatesOn[g.key] && counts[g.key] > 0)
    .sort((a, b) => counts[b.key] - counts[a.key])[0];
  const shortfallAdvice = !topGate
    ? "Not enough profiles passed. This list didn't have enough profiles; try another account or source."
    : topGate.key === "target"
      ? `Not enough profiles passed. The Target gate removed the most (${counts.target}); add more keywords or broaden your ideal lead description.`
      : `Not enough profiles passed. The ${topGate.name} gate removed the most (${counts[topGate.key]}); loosen its settings on the left.`;

  const badge = { idle: ["Ready", "text-slate-300 border-slate-500"], running: ["Scanning", "text-pink-300 border-pink-400"], done: ["Complete", "text-emerald-300 border-emerald-400"] }[phase];
  const status = phase === "idle"
    ? "Each profile drops through your filters. Only the ones that pass every gate become leads."
    : phase === "running"
      ? statusMessage || "Starting…"
      : summary
        ? `${summary.delivered} leads qualified from ${summary.total_scanned} profiles checked.`
        : "Finished.";

  return (
    <aside aria-label="Live sieve" className="rounded-2xl bg-[#0f1630] text-[#e8edfb] p-5 flex flex-col gap-4 shadow-lg lg:sticky lg:top-24">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 text-[17px] font-bold tracking-tight">Live sieve</h2>
          <p className="m-0 mt-1 text-[12px] text-[#a9b6d8] leading-snug" aria-live="polite">{status}</p>
        </div>
        <span className={`shrink-0 text-[10px] font-extrabold tracking-[0.08em] uppercase border rounded-full px-2.5 py-1 ${badge[1]}`}>{badge[0]}</span>
      </div>

      <div className="relative h-[450px] rounded-xl bg-[#141d3d] border border-[#25305a] overflow-hidden">
        {/* Target account */}
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
          <motion.div
            className="p-[3px] rounded-full"
            style={{ background: "conic-gradient(#f472b6, #a78bfa, #60a5fa, #f472b6)" }}
            animate={phase === "running" && !reduceMotion ? { rotate: 360 } : { rotate: 0 }}
            transition={phase === "running" ? { duration: 6, repeat: Infinity, ease: "linear" } : { duration: 0 }}
          >
            <div className="w-10 h-10 rounded-full bg-[#2b3768] flex items-center justify-center font-extrabold text-sm text-white">
              {(targetUsername || "?").slice(0, 1).toUpperCase()}
            </div>
          </motion.div>
          <span className="text-[12px] font-semibold text-[#c9d3ee] whitespace-nowrap">
            {handle}{collected !== undefined && phase !== "idle" ? ` · ${collected} handles` : ""}
          </span>
        </div>

        {phase === "running" && !reduceMotion &&
          PLAN.map((fate, i) => <Particle key={i} fate={fate} index={i} gatesOn={gatesOn} />)}

        {/* Gates */}
        {GATES.map((gate) => {
          const on = gatesOn[gate.key];
          const color = on ? gate.color : "#55607f";
          return (
            <div key={gate.key} className="absolute left-0 right-0" style={{ top: gate.lineY - 22 }}>
              <div className="flex items-center justify-between gap-2 px-3 pb-1.5">
                <span className="text-[11px] font-bold tracking-[0.04em] uppercase" style={{ color }}>{gate.name}</span>
                <span className="text-[12px] font-bold tabular-nums" style={{ color }}>
                  {!on ? "Off" : counts[gate.key] === null ? "—" : `−${counts[gate.key]}`}
                </span>
              </div>
              <div className="mx-3 border-t-2 border-dashed opacity-70" style={{ borderColor: color }} />
              <div className="px-3 pt-1 text-[11px] text-[#a9b6d8] truncate">{on ? gateRules[gate.key] : "Not filtering"}</div>
            </div>
          );
        })}

        {/* Qualified bucket */}
        <div className="absolute left-3 right-3 bottom-3 rounded-xl bg-[#0b3b2a] border border-[#1f6b4c] px-3.5 py-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-bold tracking-[0.04em] uppercase text-emerald-300">Qualified</span>
            <span className="text-xl font-extrabold text-white tabular-nums">
              {qualified}<span className="text-[13px] font-semibold text-emerald-200"> / {requested}</span>
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-[#134e37] overflow-hidden">
            <motion.div className="h-full rounded-full bg-emerald-500" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} />
          </div>
        </div>
      </div>

      {cappedFollowers && (
        <div className="flex flex-col gap-2 text-[12px] text-amber-100 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2.5">
          <span className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
            <span>
              Instagram only shared {collected} {summary.source_type} of {handle}. Verified and some business accounts only expose their first page, so a bigger lead count can&apos;t be reached from this list.
            </span>
          </span>
          {onUseRecentCommenters && (
            <button type="button" onClick={onUseRecentCommenters} className="self-start flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-300 text-[#3b2a00] font-bold">
              <MessageCircle className="w-3.5 h-3.5" /> Try recent commenters instead
            </button>
          )}
        </div>
      )}
      {shortfall && !cappedFollowers && (
        <p className="m-0 flex items-start gap-2 text-[12px] text-amber-100 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
          {shortfallAdvice}
        </p>
      )}
      {phase === "done" && (summary?.ai_status === "unavailable" || summary?.ai_status === "partial") && (
        <p className="m-0 text-[12px] text-[#c9d3ee] bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
          AI matching was unavailable for {summary.ai_status === "partial" ? "some" : "these"} profiles, so they were judged by keywords only.
        </p>
      )}

      {phase === "done" && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onViewRejected}
            disabled={!rejectedCount}
            className="h-10 rounded-xl border border-[#33406e] bg-[#1a2449] text-[13px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Eye className="w-4 h-4" /> Rejected ({rejectedCount})
          </button>
          <button
            type="button"
            onClick={onOpenResults}
            disabled={!summary?.delivered}
            className="h-10 rounded-xl bg-[#e8edfb] text-[#0f1630] text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Table2 className="w-4 h-4" /> Leads ({summary?.delivered || 0})
          </button>
        </div>
      )}

      <ActivityLog entries={activity} running={phase === "running"} />
    </aside>
  );
}
