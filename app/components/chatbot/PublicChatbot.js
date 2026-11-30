"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth } from "../../lib/AuthContext";

const Chatbot = dynamic(() => import("./WebsiteChatbot"), { ssr: false });
const PUBLIC_PAGES = new Set([
  "/",
  "/about",
  "/contact",
  "/pricing",
  "/faq",
  "/changelog",
  "/what-is-simpleads",
  "/why-simpleads",
  "/features",
  "/solutions",
  "/compare",
]);

export default function PublicChatbot() {
  const pathname = usePathname();
  const { token, isInitializing } = useAuth();
  // # An explicit public allowlist prevents future private routes from inheriting
  // # the widget. Unmounting on sign-in cancels the stream and discards history.
  const publicPage =
    PUBLIC_PAGES.has(pathname) ||
    ["/features/", "/solutions/", "/compare/"].some((prefix) =>
      pathname?.startsWith(prefix),
    );
  if (isInitializing || token || !publicPage) return null;
  return <Chatbot />;
}
