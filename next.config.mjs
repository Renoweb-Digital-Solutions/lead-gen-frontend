import { PHASE_PRODUCTION_SERVER } from "next/constants.js";
import { chatbotOrigin } from "./lib/chatbotOrigin.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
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
