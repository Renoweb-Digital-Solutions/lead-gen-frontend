"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Terminal } from "lucide-react";

/**
 * Component: ActivityLog
 *
 * WHAT IT DOES:
 * A compact, collapsible log of the real progress messages the backend sent
 * during an Instagram run (no filler text). It sits at the bottom of the live
 * sieve and stays after the run so users can see what happened.
 *
 * PROPS RECEIVED:
 * - `entries` (Array<{ time: string, text: string }>): oldest first.
 * - `running` (Boolean): shows a pulsing dot on the newest line.
 */
export default function ActivityLog({ entries = [], running = false }) {
  const [open, setOpen] = useState(true);
  const listRef = useRef(null);

  // # Keep the newest line in view without scrolling the page itself.
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [entries.length, open]);

  if (entries.length === 0) return null;

  return (
    <div className="rounded-xl border border-[#25305a] bg-[#0b1126]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#a9b6d8] hover:text-white"
      >
        <Terminal className="w-3.5 h-3.5" />
        Activity log
        <span className="font-semibold normal-case tracking-normal text-[#6f7ca3]">({entries.length})</span>
        <ChevronDown className={`w-3.5 h-3.5 ml-auto transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ol
          ref={listRef}
          aria-live="polite"
          className="m-0 list-none px-3 pb-2.5 max-h-[132px] overflow-y-auto flex flex-col gap-1 font-mono text-[11px] leading-snug"
        >
          {entries.map((entry, i) => {
            const latest = i === entries.length - 1;
            return (
              <li key={i} className={`flex gap-2 ${latest ? "text-[#e8edfb]" : "text-[#8d99bd]"}`}>
                <span className="shrink-0 tabular-nums text-[#5d6a92]">{entry.time}</span>
                <span className="min-w-0 break-words">
                  {entry.text}
                  {latest && running && (
                    <span className="inline-block w-1.5 h-1.5 ml-1.5 rounded-full bg-pink-400 animate-pulse align-middle" />
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
