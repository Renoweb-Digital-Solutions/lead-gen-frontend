"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { checkHealth } from "../lib/api";
import {
  Target,
  Map,
  Trash2,
  Activity,
  Menu,
  Camera,
  Sun,
  Moon,
  LifeBuoy,
} from "lucide-react";
import HeaderCreditBalance from "./HeaderCreditBalance";
import AccountMenu from "./AccountMenu";
import SupportTicketModal from "./SupportTicketModal";
import { useRouter } from "next/navigation";

/**
 * Component: Header
 *
 * WHAT IT DOES:
 * Renders the top navigation bar of the application. It includes the Renoweb logo,
 * module tabs (Lead Gen Pipeline / Google Maps) for switching between tools,
 * a real-time health status indicator for the backend API (polls every 30s),
 * and a "Clear All" button to reset the form session.
 *
 * PROPS RECEIVED:
 * - `onClearAll` (Function): Callback executed when the user clicks the "Clear All" button.
 * - `activeModule` (String): Currently active module — "leadgen" or "gmaps".
 * - `onModuleChange` (Function): Callback to switch between modules.
 *   Comes from: e:\WORK\Renoweb\lead-gen\app\components\LeadGenApp.js
 *
 * PROPS OUTGOING: None.
 */

import { PIPELINES as MODULES } from "../lib/pipelinesConfig";

// # The API status indicator is a developer aid: shown only when APP_ENV=development.
const IS_DEV = process.env.NEXT_PUBLIC_APP_ENV === "development";

const noopSubscribe = () => () => {};

export default function Header({
  onClearAll,
  activeModule,
  onModuleChange,
  onToggleSidebar,
  isDark,
  onToggleTheme,
  creditRefreshKey = "",
}) {
  const [health, setHealth] = useState(null);
  const [supportOpen, setSupportOpen] = useState(false);
  // # Floating controls are portaled to <body>: the header's backdrop-blur would
  // # otherwise become the containing block for position:fixed children.
  // # Portals need document, so render them only on the client.
  const isClient = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const router = useRouter();

  useEffect(() => {
    if (!IS_DEV) return;
    let active = true;
    const check = async () => {
      try {
        const data = await checkHealth();
        if (active) setHealth(data);
      } catch {
        if (active) setHealth(null);
      }
    };
    check();
    const interval = setInterval(check, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const header = (
    <header className="rw-header shadow-sm border-b border-border bg-surface/90 backdrop-blur-md">
      {/* Left: Logo + Module Tabs */}
      <div className="rw-header-brand">
        {/* Hamburger (Mobile Only) */}
        <button
          className="rw-header-menu lg:hidden mr-3 text-brand-dark p-2 hover:bg-[var(--rw-border)] rounded-md transition-colors"
          onClick={onToggleSidebar ? onToggleSidebar : undefined}
          aria-label="Toggle menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Logo */}
        <div
          onClick={() => router.push("/dashboard")}
          className="rw-header-logo cursor-pointer transition-opacity hover:opacity-80"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 3,
          }}
        >
          <div
            className="rw-header-wordmark"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 3,
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            <span style={{ color: "var(--rw-deep-blue)" }}>SIMPLE</span>
            <span style={{ color: "var(--rw-bright-blue)" }}>ADS</span>
          </div>
        </div>

        {/* Divider */}
        <div
          style={{
            width: 1,
            height: 24,
            background: "var(--rw-border)",
            marginRight: 8,
          }}
        />

        {/* Module Tabs (Dropdown) */}
        <div className="hidden lg:flex relative items-center h-full group">
          {/* Active Module Trigger */}
          <div className="flex items-center gap-2 px-4 h-full cursor-pointer text-brand-dark font-semibold border-b-[2.5px] border-brand-sky transition-colors hover:text-brand-sky">
            {(() => {
              const activeModuleObj =
                MODULES.find((m) => m.id === activeModule) || MODULES[0];
              const ActiveIcon = activeModuleObj.icon;
              return (
                <>
                  <ActiveIcon className="w-4 h-4 text-brand-sky" />
                  <span className="text-[14px] font-bold">
                    {activeModuleObj.label}
                  </span>
                </>
              );
            })()}
            <svg
              className="w-4 h-4 text-gray-400 group-hover:rotate-180 transition-transform duration-200"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </div>

          {/* Dropdown Menu */}
          <div className="absolute top-[calc(100%-1px)] left-0 mt-0 w-56 bg-surface border border-border rounded-b-xl shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 overflow-hidden">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              const isActive = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    if (onModuleChange) {
                      onModuleChange(mod.id);
                    } else {
                      sessionStorage.setItem(
                        "renoweb-active-module",
                        JSON.stringify(mod.id),
                      );
                      window.dispatchEvent(new Event("local-session-storage"));
                      router.push("/dashboard");
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--rw-surface-hover)] ${isActive ? "bg-[var(--rw-surface-hover)]/50 text-[#023dbb] font-semibold" : "text-gray-600"}`}
                >
                  <Icon
                    className={`w-4 h-4 ${isActive ? "text-[#308fef]" : "text-gray-400"}`}
                  />
                  <span className="text-[13.5px]">{mod.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right side */}
      <div className="rw-header-actions flex items-center gap-2 lg:gap-4">
        {/* # Keep the wallet visible across tools; refresh after reservations and settlement. */}
        <div className="rw-header-wallet">
          <HeaderCreditBalance refreshKey={creditRefreshKey} />
        </div>
        {/* Desktop-only items */}
        <div className="hidden lg:flex items-center gap-4">
          {/* Health status (development only) */}
          {IS_DEV && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                color: "var(--rw-text-muted)",
              }}
            >
              <div
                className={`rw-status-dot relative ${
                  health?.ok
                    ? "rw-status-dot-online shadow-[0_0_8px_rgba(16,185,129,0.6)]"
                    : "rw-status-dot-offline shadow-[0_0_8px_rgba(239,68,68,0.6)]"
                }`}
              >
                {health?.ok ? (
                  <div className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-75" />
                ) : (
                  <div className="absolute inset-0 rounded-full bg-red-400 animate-ping opacity-75" />
                )}
              </div>
              <span className="font-medium">
                {health?.ok ? "API Online" : "API Offline"}
              </span>
            </div>
          )}

          {/* Clear Data button */}
          {onClearAll && (
            <button
              type="button"
              className="rw-btn rw-btn-ghost hover:bg-red-50"
              onClick={onClearAll}
              style={{
                color: "var(--rw-error)",
                fontSize: 13,
              }}
            >
              <Trash2 className="w-4 h-4" />
              <span className="rw-hide-mobile font-medium">
                {activeModule === "gmaps"
                  ? "Clear GMaps Data"
                  : activeModule === "youtube"
                    ? "Clear YouTube Data"
                    : activeModule === "instagram"
                      ? "Clear Instagram Data"
                      : activeModule === "b2b"
                        ? "Clear B2B Data"
                        : activeModule === "investors"
                          ? "Clear Investor Data"
                          : "Clear Pipeline"}
              </span>
            </button>
          )}
        </div>

        {/* Support button (opens the support ticket / FAQ modal) */}
        <button
          type="button"
          className="rw-header-support rw-btn rw-btn-ghost hover:bg-[var(--rw-surface-hover)] p-2 lg:px-3 lg:py-2 text-brand-sky"
          // # Hold feedback prompts while the user is writing a support request.
          data-feedback-blocking={supportOpen ? "true" : undefined}
          onClick={() => setSupportOpen(true)}
          title="Support"
        >
          <LifeBuoy className="w-5 h-5 lg:w-4 lg:h-4 text-brand-sky" />
          <span className="hidden lg:inline font-bold text-[13px] ml-1">
            Support
          </span>
        </button>

        {/* # Preserve billing/settings navigation within main's header layout. */}
        <div className="rw-header-logout flex items-center">
          <AccountMenu />
        </div>
      </div>
    </header>
  );

  return (
    <>
      {header}
      {isClient &&
        createPortal(
          <>
            {/* Floating theme toggle (bottom-right) */}
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
                aria-label={
                  isDark ? "Switch to Light Mode" : "Switch to Dark Mode"
                }
                className="fixed bottom-6 right-6 z-[120] bg-[#023dbb] hover:bg-[#308fef] text-white rounded-full p-4 shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 flex items-center justify-center group"
              >
                {isDark ? (
                  <Sun className="w-6 h-6 group-hover:rotate-45 transition-transform" />
                ) : (
                  <Moon className="w-6 h-6 group-hover:-rotate-12 transition-transform" />
                )}
              </button>
            )}
            <SupportTicketModal
              isOpen={supportOpen}
              onClose={() => setSupportOpen(false)}
            />
          </>,
          document.body,
        )}
    </>
  );
}
