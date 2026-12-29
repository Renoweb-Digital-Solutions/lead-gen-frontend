import { PHASE_PRODUCTION_SERVER } from "next/constants.js";
import { chatbotOrigin } from "./lib/chatbotOrigin.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // # Keep Turbopack's dev cache in memory only. A stale on-disk cache made
    // # `next dev` panic with "Next.js package not found" and reload endlessly.
    turbopackFileSystemCacheForDev: false,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // # Expose APP_ENV to the browser (inlined at build time). Dev-only UI such as
  // # the API status indicator renders only when this is "development".
  env: {
    NEXT_PUBLIC_APP_ENV: process.env.APP_ENV || "",
  },
};

export default function configureNext(phase) {
  // # Check runtime deployment variables at `next start`, rather than requiring
  // # production secrets during a build. Local `next dev` keeps blank defaults.
  if (phase === PHASE_PRODUCTION_SERVER) {
    chatbotOrigin(undefined, true);
    if (!process.env.CHATBOT_TRUSTED_IP_HEADER?.trim()) {
      console.warn(
        "[chatbot] CHATBOT_TRUSTED_IP_HEADER is unset: visitors share a rate-limit bucket. Configure it only for a header overwritten by your trusted proxy.",
      );
    }
  }
  return nextConfig;
}
