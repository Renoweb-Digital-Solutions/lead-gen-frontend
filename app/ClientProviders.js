"use client";

import { AuthProvider } from "./lib/AuthContext";
import FeedbackWidget from "./components/FeedbackWidget";
import { useSessionState } from "./hooks/useSessionState";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import PublicChatbot from "./components/chatbot/PublicChatbot";

export default function ClientProviders({
  children,
  developmentLogin = false,
}) {
  const [isDark] = useSessionState("renoweb-theme-dark", false);
  const pathname = usePathname();
  // # Checkout keeps its focused layout without floating assistant or feedback overlays.
  const focusedCheckout =
    pathname === "/checkout" || pathname?.startsWith("/checkout/");

  useEffect(() => {
    // Only allow dark mode on dashboard and profile routes
    const isDashboardRoute =
      pathname !== "/" && !pathname?.startsWith("/admin");

    if (isDark && isDashboardRoute) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.setAttribute("data-theme", "light");
    }
  }, [isDark, pathname]);

  return (
    <AuthProvider developmentLogin={developmentLogin}>
      {children}
      {/* # Support now lives in the dashboard Header; the floating bubble is the theme toggle. */}
      {/* # The website assistant is restricted to signed-out public pages. */}
      {!focusedCheckout && <PublicChatbot />}
      {/* # Feedback lives inside authentication and stays independent of pipeline execution. */}
      {!focusedCheckout && <FeedbackWidget />}
    </AuthProvider>
  );
}
