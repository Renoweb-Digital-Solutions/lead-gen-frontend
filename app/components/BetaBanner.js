"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { AlertCircle } from "lucide-react";

export default function BetaBanner() {
  const pathname = usePathname();

  // # Keep the beta notice on normal pages/dashboard, away from private
  // # workspaces and payment receipts. Match complete route boundaries.
  const isWorkspace = ["/admin", "/partners", "/payment", "/checkout"].some(
    (root) => pathname === root || pathname?.startsWith(`${root}/`),
  );
  if (isWorkspace) return null;

  return (
    <div className="bg-[#308FEF] text-white px-4 py-2 text-sm font-medium flex items-center justify-center gap-2 shadow-sm border-b border-blue-400 relative z-50">
      <AlertCircle size={16} className="text-white shrink-0" />
      <span className="text-center text-xs leading-relaxed sm:text-sm">
        <strong className="font-bold text-white tracking-wide">BETA</strong>{" "}
        &middot;{" "}
        <span className="sm:hidden">
          AI-generated content may contain mistakes.
        </span>
        <span className="hidden sm:inline">
          Simpleads is currently in beta. Some features are experimental and
          AI-generated content may occasionally make mistakes.
        </span>
      </span>
    </div>
  );
}
