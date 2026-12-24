"use client";
// # Header visibility records results exposure without inspecting table contents.

import { useEffect, useState } from "react";
import { useSpring, animated } from "@react-spring/web";
import { useDrag } from "@use-gesture/react";
import { X, Download, ChevronUp } from "lucide-react";
import InstagramResultsGrid from "./InstagramResultsGrid";

// # Height of the closed results bar; InstagramView reserves matching space.
export const PEEK_PX = 64;

export default function InstagramResultsBottomSheet({ isOpen, onOpen, onClose, onExport, data, subtitle, rejected = [], tab = "qualified", onTabChange, peek = false }) {
  // # Rejected profiles (with the stage and reason) let users audit and tune filters.
  const showingRejected = tab === "rejected" && rejected.length > 0;
  const rows = showingRejected ? rejected : data;
  // Height of the bottom sheet (vh)
  const SHEET_HEIGHT_VH = 85;
  // # Only mounted on the client (results load from sessionStorage after mount).
  const [sheetHeightPx] = useState(() => (window.innerHeight * SHEET_HEIGHT_VH) / 100);

  // # Closed: either a slim bar (PEEK_PX tall; the page reserves the same space
  // # at its bottom so nothing is hidden) or fully off-screen.
  const closedY = peek ? sheetHeightPx - PEEK_PX : sheetHeightPx + 48;

  // Spring for the Y position of the sheet
  // # Start off-screen so the bar slides up when results arrive.
  const [{ y }, api] = useSpring(() => ({
    y: sheetHeightPx + 48,
    config: { tension: 280, friction: 32 }
  }));

  // Spring for backdrop opacity
  const [{ opacity }, backdropApi] = useSpring(() => ({
    opacity: 0,
    config: { tension: 250, friction: 25 }
  }));

  // Open / Close animation logic
  useEffect(() => {
    if (isOpen) {
      api.start({ y: 0 });
      backdropApi.start({ opacity: 1 });
      document.body.style.overflow = 'hidden';
    } else {
      api.start({ y: closedY });
      backdropApi.start({ opacity: 0 });
      document.body.style.overflow = '';
    }
  }, [isOpen, api, backdropApi, closedY]);

  // Drag gesture handler
  const bind = useDrag(({ active, offset: [, oy], velocity: [, vy], direction: [, dy], cancel }) => {
    // Prevent dragging up past the top
    if (oy < 0) {
      cancel();
      oy = 0;
    }

    if (active) {
      api.start({ y: oy, immediate: true });
    } else {
      // Finger released. Determine if we should close or snap back.
      const shouldClose = oy > sheetHeightPx * 0.3 || (vy > 0.5 && dy > 0);

      if (shouldClose) {
        onClose();
      } else {
        if (onOpen) onOpen(); // Set parent state to open
        api.start({ y: 0, immediate: false });
      }
    }
  }, {
    from: () => [0, y.get()],
    bounds: { top: 0 },
    rubberband: true
  });

  return (
    <>
      {/* Backdrop */}
      <animated.div
        style={{
          opacity,
          pointerEvents: isOpen ? "auto" : "none",
        }}
        className="fixed inset-0 z-[100] bg-pink-900/15 backdrop-blur-[2px]"
        onClick={onClose}
      />

      {/* Sheet */}
      <animated.div
        style={{
          y,
          height: `${SHEET_HEIGHT_VH}vh`
        }}
        aria-hidden={!isOpen && !peek}
        inert={!isOpen && !peek}
        className="fixed bottom-0 left-0 right-0 z-[110] bg-[var(--rw-surface)] rounded-t-[32px] border-t border-[var(--rw-border)] shadow-[0_-15px_40px_rgba(219,39,119,0.15)] flex flex-col will-change-transform"
      >
        <div
          {...bind()}
          onClick={() => { if (!isOpen && onOpen) onOpen(); }}
          className="relative w-full pt-3 pb-3 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing touch-none group hover:bg-pink-500/[0.02] transition-colors rounded-t-[32px]"
        >
          {/* Main Grip Handle */}
          <div className="flex items-center justify-center w-16 h-1.5 rounded-full bg-gray-400/50 group-hover:bg-pink-400/60 transition-colors mb-2" />

          {!isOpen && peek && (
            <div className="flex items-center gap-2 text-[13px] font-semibold text-brand-dark">
              <span>
                {data?.length || 0} leads ready
                {rejected.length > 0 && <span className="text-gray-500 font-medium"> · {rejected.length} rejected</span>}
              </span>
              <span className="flex items-center gap-0.5 text-pink-600 font-bold">
                View results <ChevronUp className="w-4 h-4" />
              </span>
            </div>
          )}
        </div>

        {/* Header: title + close on top, tabs + export below (stacks cleanly on phones). */}
        <div className="px-4 sm:px-8 pb-4 border-b border-pink-500/5 flex flex-col gap-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 data-analytics-section={isOpen ? "results" : undefined} className="text-lg sm:text-2xl font-bold font-display text-brand-dark leading-tight m-0">
                Instagram Results
              </h2>
              <p className="text-[12px] sm:text-[13px] font-medium text-gray-500 m-0 mt-0.5">
                {showingRejected
                  ? `${rejected.length} profiles filtered out, with the reason`
                  : subtitle || `${data?.length || 0} leads ready for export`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close results"
              className="shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[var(--rw-border)] flex items-center justify-center text-gray-500 hover:bg-gray-200 hover:text-brand-dark transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {rejected.length > 0 && onTabChange ? (
              <div role="tablist" className="flex gap-1 p-1 bg-[var(--rw-surface-hover)] rounded-xl border border-border">
                {[
                  { id: "qualified", label: `Qualified (${data?.length || 0})` },
                  { id: "rejected", label: `Rejected (${rejected.length})` },
                ].map((t) => {
                  const active = (showingRejected ? "rejected" : "qualified") === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onTabChange(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-bold whitespace-nowrap transition-colors ${
                        active ? "bg-surface text-pink-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            ) : <span />}
            <button
              type="button"
              data-analytics-action="export_csv"
              onClick={() => onExport(rows, showingRejected ? "rejected" : "leads")}
              className="flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 bg-gradient-to-r from-pink-500 to-purple-500 text-white rounded-xl font-bold text-[13px] whitespace-nowrap hover:shadow-lg hover:shadow-pink-500/20 transition-all duration-300"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Body / Grid */}
        <div className="flex-1 overflow-hidden bg-[var(--rw-surface-hover)] p-2 sm:p-6 pb-6 sm:pb-8">
          {/* # Remount per tab so pagination and the category filter reset. */}
          <InstagramResultsGrid key={showingRejected ? "rejected" : "qualified"} data={rows} />
        </div>
      </animated.div>
    </>
  );
}
