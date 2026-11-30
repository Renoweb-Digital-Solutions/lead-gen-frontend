// # Resolve the visitor-facing origin independently of internal proxy hosts.
// # Production must declare it explicitly; development can use the request URL.
export function chatbotOrigin(
  requestUrl,
  production = process.env.NODE_ENV === "production",
) {
  const configured = process.env.CHATBOT_PUBLIC_ORIGIN?.trim();
  if (!configured && production) {
    throw new Error(
      "Set CHATBOT_PUBLIC_ORIGIN to the public HTTPS website origin before starting production.",
    );
  }
  if (!configured) return new URL(requestUrl).origin;

  let origin;
  try {
    origin = new URL(configured);
  } catch {
    throw new Error("CHATBOT_PUBLIC_ORIGIN must be a valid website origin.");
  }
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (production && origin.protocol !== "https:")
  ) {
    throw new Error(
      "CHATBOT_PUBLIC_ORIGIN must be an HTTPS origin in production, without a path, query or credentials.",
    );
  }
  return origin.origin;
}
